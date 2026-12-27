#!/usr/bin/env python3
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
LINE = "    const value = lookup(table, key + {:d}); if (value === undefined) return fallback; // đo tệp lớn\n"


def make(path, megabytes):
    size = megabytes * 1_000_000
    with open(path, "w", encoding="utf-8") as f:
        done = number = 0
        while done < size:
            line = LINE.format(number)
            f.write(line)
            done += len(line.encode())
            number += 1
    return number


def run(kind, path, limit=600):
    env = {**os.environ, "QT_QPA_PLATFORM": "offscreen", "EDIT_BENCH_FILE": str(path), "EDIT_BENCH_KIND": kind}
    try:
        r = subprocess.run(["qs", "-n", "-p", str(HERE / "edit-bench/shell.qml")], env=env, capture_output=True, text=True, timeout=limit)
    except subprocess.TimeoutExpired:
        return {"failed": f"over {limit} s"}
    for line in r.stdout.splitlines() + r.stderr.splitlines():
        if "RESULT " in line:
            return json.loads(line.split("RESULT ", 1)[1].removesuffix("\x1b[0m"))
    return {"failed": f"exit {r.returncode}"}


def main():
    sizes = [int(a) for a in sys.argv[1:]] or [1, 10, 100]
    with tempfile.TemporaryDirectory(prefix="edit-bench-") as d:
        for size in sizes:
            path = Path(d) / f"{size}.txt"
            lines = make(path, size)
            for kind in ("textedit", "textedit-fixed", "lines"):
                print(f"{size} MB, {lines} lines, {kind}: {run(kind, path)}", flush=True)


if __name__ == "__main__":
    main()
