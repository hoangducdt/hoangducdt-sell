#!/usr/bin/env python3
import array
import os
import signal
import subprocess
import sys
import threading
import time

STOP = threading.Event()
PROCS = []
LOCK = threading.Lock()
LEVELS = {}


def _stop(*_):
    STOP.set()
    with LOCK:
        for p in list(PROCS):
            try:
                p.terminate()
            except OSError:
                pass


def _watch(target):
    env = os.environ.copy()
    env["PULSE_PROP_application.name"] = "sell-meter"
    env["PULSE_PROP_media.name"] = "Peak detect"
    cmd = ["parec", "--raw", "--format=s16le", "--rate=4000", "--channels=1", "--latency-msec=40"]
    if target.startswith("i:"):
        cmd.append("--monitor-stream=" + target[2:])
    elif target.startswith("s:"):
        cmd.extend(["-d", target[2:]])
    else:
        return
    try:
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env)
    except OSError:
        return
    with LOCK:
        PROCS.append(proc)
    try:
        chunk_bytes = 320
        while not STOP.is_set():
            data = proc.stdout.read(chunk_bytes)
            if not data:
                break
            samples = array.array("h")
            samples.frombytes(data[: len(data) - (len(data) % 2)])
            peak = max((abs(v) for v in samples), default=0) / 32768.0
            with LOCK:
                LEVELS[target] = min(1.0, peak)
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=1)
        except Exception:
            try:
                proc.kill()
            except OSError:
                pass
        with LOCK:
            LEVELS[target] = 0.0
            if proc in PROCS:
                PROCS.remove(proc)


def main():
    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)
    targets = [a for a in sys.argv[1:13] if a.startswith(("s:", "i:"))]
    if not targets:
        return 0
    threads = []
    for t in targets:
        LEVELS[t] = 0.0
        th = threading.Thread(target=_watch, args=(t,), daemon=True)
        th.start()
        threads.append(th)
    last = {}
    while not STOP.is_set():
        time.sleep(0.06)
        with LOCK:
            snap = dict(LEVELS)
        lines = []
        for k, v in snap.items():
            rv = round(v, 3)
            if last.get(k) != rv:
                last[k] = rv
                lines.append(f"{k} {rv:.3f}")
        if lines:
            try:
                sys.stdout.write("\n".join(lines) + "\n")
                sys.stdout.flush()
            except BrokenPipeError:
                STOP.set()
                break
    return 0


if __name__ == "__main__":
    sys.exit(main())
