#!/usr/bin/env python3
import argparse
import hashlib
import os
import signal
import subprocess
import sys
import time

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def grab(region):
    return hashlib.sha1(subprocess.run(["grim", "-g", region, "-t", "ppm", "-"], capture_output=True, check=True).stdout).hexdigest()


def wait_change(region, before, limit):
    t0 = time.monotonic()
    while time.monotonic() - t0 < limit:
        if grab(region) != before:
            return time.monotonic() - t0
        time.sleep(0.02)
    return None


def wait_still(region, quiet, limit):
    t0 = time.monotonic()
    last, since = grab(region), time.monotonic()
    while time.monotonic() - t0 < limit:
        time.sleep(0.02)
        now = grab(region)
        if now != last:
            last, since = now, time.monotonic()
        elif time.monotonic() - since >= quiet:
            return since - t0
    return None


def pids_of(pattern, state):
    mark = b"XDG_STATE_HOME=" + os.fsencode(state)
    found = []
    for pid in subprocess.run(["pgrep", "-f", pattern], capture_output=True, text=True).stdout.split():
        try:
            with open(f"/proc/{pid}/environ", "rb") as f:
                if mark in f.read().split(b"\0"):
                    found.append(int(pid))
        except OSError:
            pass
    return found


def close_app(state):
    for pid in pids_of("app-files.qml", state):
        os.kill(pid, signal.SIGTERM)


def rss_kib(pattern, state):
    total = 0
    for pid in pids_of(pattern, state):
        try:
            with open(f"/proc/{pid}/status") as f:
                total += next(int(line.split()[1]) for line in f if line.startswith("VmRSS:"))
        except (OSError, StopIteration):
            pass
    return total


def vinput(size, *cmd):
    subprocess.run([os.path.join(os.environ["SELL_NESTED"], "vinput"), *size, *cmd], check=True)


def main():
    ap = argparse.ArgumentParser(description="Time and RSS of the file manager on a big folder, inside nested niri")
    ap.add_argument("folder")
    ap.add_argument("--state", required=True, help="XDG_STATE_HOME for the app, so the real one is never written")
    ap.add_argument("--bindir", default="", help="SELL_FILES_BINDIR")
    ap.add_argument("--size", nargs=2, default=["1256", "1010"], metavar=("W", "H"))
    ap.add_argument("--count-region", default="470,150 200x24", help="the item count next to the sort chips")
    ap.add_argument("--list-region", default="230,200 1000x780")
    a = ap.parse_args()
    if "SELL_NESTED" not in os.environ:
        sys.exit('run eval "$(scripts/dev-nested.sh --env)" first')
    env = dict(os.environ, XDG_STATE_HOME=a.state)
    if a.bindir:
        env["SELL_FILES_BINDIR"] = a.bindir
    os.makedirs(a.state, exist_ok=True)
    helper = os.path.join(a.bindir, "sell-files") if a.bindir else "sell-files"
    for path, label in ((a.folder, "cold start"), (os.environ["HOME"], "cold start (home)")):
        close_app(a.state)
        time.sleep(1)
        before = grab(a.count_region)
        subprocess.Popen([os.path.join(REPO, "scripts/app.sh"), "files", path], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        t = wait_change(a.count_region, before, 30)
        subprocess.run(["niri", "msg", "action", "maximize-column"])
        settle = wait_still(a.count_region, 0.5, 30)
        print(f"{label}: first change {t if t is None else round(t, 2)} s, still after {settle if settle is None else round(settle, 2)} s")
    time.sleep(1)
    print(f"home: app RSS {rss_kib('app-files.qml', a.state) // 1024} MiB, sell-files {rss_kib(helper, a.state) // 1024} MiB")
    vinput(a.size, "m", "700", "600", "c", "k", "ctrl+l", "t", a.folder)
    before = grab(a.list_region)
    vinput(a.size, "k", "Return")
    t = wait_change(a.list_region, before, 30)
    settle = wait_still(a.list_region, 0.5, 30)
    print(f"home -> folder: first change {t if t is None else round(t, 2)} s, still after {settle if settle is None else round(settle, 2)} s")
    time.sleep(1)
    print(f"folder: app RSS {rss_kib('app-files.qml', a.state) // 1024} MiB, sell-files {rss_kib(helper, a.state) // 1024} MiB")
    for view, key in (("grid", "ctrl+1"), ("list", "ctrl+2")):
        vinput(a.size, "k", key, "w", "500", "m", "700", "600")
        t0 = time.monotonic()
        vinput(a.size, "k", "End")
        settle = wait_still(a.list_region, 0.3, 30)
        print(f"{view}: End key, still after {settle if settle is None else round(settle, 2)} s (total {round(time.monotonic() - t0, 2)} s)")
        t0 = time.monotonic()
        vinput(a.size, "k", "Home", "w", "300", *sum((["s", "20", "w", "16"] for _ in range(20)), []))
        print(f"{view}: Home, then 400 scroll notches 16 ms apart, sent in {round(time.monotonic() - t0, 2)} s")
        time.sleep(1)
        print(f"{view}: app RSS {rss_kib('app-files.qml', a.state) // 1024} MiB")
    close_app(a.state)


if __name__ == "__main__":
    main()
