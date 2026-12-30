#!/usr/bin/env python3
import os
import shutil
import statistics
import subprocess
import sys
import tempfile
import time


def timed(argv, data=b"", db=None, path=None):
    if db and argv[0] == "cliphist":
        argv = [argv[0], "-db-path", db] + argv[1:]
    with (open(path, "rb") if path else tempfile.TemporaryFile()) as feed:
        if not path:
            feed.write(data)
            feed.seek(0)
        start = time.perf_counter()
        pid = os.fork()
        if pid == 0:
            os.dup2(feed.fileno(), 0)
            devnull = os.open(os.devnull, os.O_WRONLY)
            os.dup2(devnull, 1)
            os.dup2(devnull, 2)
            os.execvp(argv[0], argv)
        _, status, usage = os.wait4(pid, 0)
        elapsed = time.perf_counter() - start
    if os.waitstatus_to_exitcode(status) != 0:
        raise RuntimeError(f"{argv} exit {status}")
    return elapsed, usage.ru_maxrss


def text_item(i):
    return (f"entry {i} " + "lorem ipsum dolor sit amet " * (1 + i % 20)).encode()


def image(root, w, h, k):
    path = os.path.join(root, f"img-{w}-{k}.png")
    subprocess.run(["magick", "-size", f"{w}x{h}", "plasma:", "-seed", str(k), "-depth", "8", path], check=True)
    return path


def gpg_encrypt(src, dst):
    argv = ["gpg", "--batch", "--yes", "--quiet", "--no-tty", "--pinentry-mode", "loopback",
            "--no-symkey-cache", "--homedir", os.path.dirname(dst), "--passphrase-fd", "0",
            "--symmetric", "--cipher-algo", "AES256", "-o", dst, src]
    return timed(argv, b"bench-key")


def stats(label, samples):
    times = [t * 1000 for t, _ in samples]
    rss = max(m for _, m in samples) / 1024
    print(f"{label:<38} median {statistics.median(times):8.1f} ms  max {max(times):8.1f} ms  rss {rss:6.1f} MiB")


def fake_keyring(root):
    folder = os.path.join(root, "bin")
    os.mkdir(folder)
    key = os.path.join(root, "key")
    scripts = {"busctl": "echo 'b false'",
               "secret-tool": f'case $1 in store) cat > "{key}" ;; lookup) cat "{key}" 2>/dev/null || exit 1 ;; esac'}
    for name, text in scripts.items():
        with open(os.open(os.path.join(folder, name), os.O_CREAT | os.O_WRONLY, 0o700), "w") as f:
            f.write(f"#!/bin/sh\n{text}\n")
    os.environ["PATH"] = folder + ":" + os.environ["PATH"]


def sell(binary, counts, where):
    root = tempfile.mkdtemp(prefix="clip-bench-", dir=where)
    try:
        fake_keyring(root)
        store = ["--dir", os.path.join(root, "clip")]
        subprocess.run([binary, "seal"] + store, check=True)
        put = [binary, "store", "--max-items", "5000"] + store
        filled = 0
        for n in counts:
            fill = [timed(put, text_item(i)) for i in range(filled, n)]
            filled = n
            print(f"--- {n} sealed text entries in {where}")
            stats("store text (fill)", fill)
            stats("store text (one more)", [timed(put, text_item(10**6 + k)) for k in range(20)])
            stats("list", [timed([binary, "list"] + store) for _ in range(20)])
            stats("get newest", [timed([binary, "get"] + store + ["newest"]) for _ in range(20)])
        for w, h in [(1920, 1080), (3840, 2160), (7680, 4320)]:
            pngs = [image(root, w, h, k) for k in range(3)]
            size = os.path.getsize(pngs[0]) / 1048576
            stats(f"store png {w}x{h} ({size:.1f} MiB)", [timed(put, path=p) for p in pngs])
            stats("get it", [timed([binary, "get"] + store + ["newest"]) for _ in range(5)])
            for p in pngs:
                os.remove(p)
        stats("list, with pictures", [timed([binary, "list"] + store) for _ in range(20)])
    finally:
        shutil.rmtree(root)


def main():
    if sys.argv[1:2] == ["--sell"]:
        sell(os.path.abspath(sys.argv[2]), [int(x) for x in (sys.argv[4:] or ["750", "5000"])], os.path.abspath(sys.argv[3]))
        return
    counts = [int(x) for x in (sys.argv[1:] or ["750", "5000"])]
    root = tempfile.mkdtemp(prefix="clip-bench-", dir=os.environ.get("XDG_RUNTIME_DIR"))
    try:
        os.chmod(root, 0o700)
        stats("baseline: true (rss floor of this harness)", [timed(["true"]) for _ in range(5)])
        db = os.path.join(root, "db")
        filled = 0
        for n in counts:
            fill = [timed(["cliphist", "-max-items", "5000", "store"], text_item(i), db) for i in range(filled, n)]
            filled = n
            print(f"--- {n} text entries, db {os.path.getsize(db) / 1024:.0f} KiB")
            stats("store text (fill)", fill)
            stats("store text (one more)", [timed(["cliphist", "-max-items", "5000", "store"], text_item(10**6 + k), db) for k in range(20)])
            stats("list", [timed(["cliphist", "list"], b"", db) for _ in range(20)])
            newest = subprocess.run(["cliphist", "-db-path", db, "list"], capture_output=True, check=True).stdout.split(b"\n")[0]
            stats("decode newest", [timed(["cliphist", "decode"], newest, db) for _ in range(20)])
            stats("gpg encrypt whole db", [gpg_encrypt(db, os.path.join(root, "db.gpg")) for _ in range(5)])
        for w, h in [(1920, 1080), (3840, 2160), (7680, 4320)]:
            pngs = [image(root, w, h, k) for k in range(3)]
            label = f"store png {w}x{h} ({os.path.getsize(pngs[0]) / 1048576:.1f} MiB)"
            stats(label, [timed(["cliphist", "-max-items", "5000", "store"], db=db, path=p) for p in pngs])
            for p in pngs:
                os.remove(p)
        print(f"--- with images, db {os.path.getsize(db) / 1048576:.1f} MiB")
        stats("list", [timed(["cliphist", "list"], b"", db) for _ in range(10)])
        stats("gpg encrypt whole db", [gpg_encrypt(db, os.path.join(root, "db.gpg")) for _ in range(3)])
    finally:
        shutil.rmtree(root)


if __name__ == "__main__":
    main()
