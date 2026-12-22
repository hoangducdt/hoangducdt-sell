#!/usr/bin/env python3
import fcntl
import os
import struct
import subprocess
import sys
import time

USAGE = """6.163: a virtual gamepad (uinput) against scripts/pad-read.py, end to end (docs/6.163-gamepad-test-exclusive.md).

  pad-virtual.py        needs write access to /dev/uinput; prints one "ok …" per check, exit 1 on the first failure

A button is held at first, so pad-read.py waits: every reader hears the pad. Then it is let go, pad-read.py takes the
pad, and only pad-read.py hears it. At its end the pad is everyone's again."""

READER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts", "pad-read.py")
NAME = b"Sell virtual pad"
KEYS = [0x130, 0x131, 0x133, 0x134, 0x136, 0x137, 0x13a, 0x13b, 0x13c, 0x13d, 0x13e]
STICK, TRIGGER, HAT = (-32768, 32767, 128), (0, 255, 0), (-1, 1, 0)
AXES = {0: STICK, 1: STICK, 2: TRIGGER, 3: STICK, 4: STICK, 5: TRIGGER, 0x10: HAT, 0x11: HAT}
UI_SET_EVBIT, UI_SET_KEYBIT, UI_SET_ABSBIT = 0x40045564, 0x40045565, 0x40045567
UI_DEV_CREATE, UI_DEV_DESTROY = 0x5501, 0x5502


def create():
    fd = os.open("/dev/uinput", os.O_WRONLY)
    for kind in (1, 3):
        fcntl.ioctl(fd, UI_SET_EVBIT, kind)
    for key in KEYS:
        fcntl.ioctl(fd, UI_SET_KEYBIT, key)
    table = {name: [0] * 64 for name in ("hi", "lo", "fuzz", "flat")}
    for code, (lo, hi, flat) in AXES.items():
        fcntl.ioctl(fd, UI_SET_ABSBIT, code)
        table["lo"][code], table["hi"][code], table["flat"][code] = lo, hi, flat
    os.write(fd, struct.pack("80sHHHHI", NAME, 3, 0xfffe, 1, 1, 0)
             + b"".join(struct.pack("64i", *table[n]) for n in ("hi", "lo", "fuzz", "flat")))
    fcntl.ioctl(fd, UI_DEV_CREATE)
    return fd


def nodes():
    for _ in range(50):
        with open("/proc/bus/input/devices", encoding="utf8") as f:
            for block in f.read().split("\n\n"):
                if NAME.decode() in block:
                    handlers = block.split("Handlers=")[1].split("\n")[0].split()
                    found = ["/dev/input/" + next(h for h in handlers if h.startswith(k)) for k in ("event", "js")]
                    if all(os.access(p, os.R_OK) for p in found):
                        return found
        time.sleep(0.1)
    sys.exit("the virtual pad did not appear")


def send(fd, *events):
    for kind, code, value in (*events, (0, 0, 0)):
        os.write(fd, struct.pack("@llHHi", 0, 0, kind, code, value))
    time.sleep(0.05)


def drain(fd):
    time.sleep(0.2)
    out = b""
    while True:
        try:
            out += os.read(fd, 65536)
        except BlockingIOError:
            return out


def js_events(raw):
    return [tuple(raw[i + 4:i + 8]) for i in range(0, len(raw), 8)]


def reader_events(raw):
    lines = raw.decode().splitlines()
    return [tuple(map(int, line.split()[4:])) for line in lines if line[0].isdigit()], [x for x in lines if x[0].isalpha()]


def check(what, good, seen=""):
    print(("ok " if good else "FAILED ") + what + ("" if good else ": " + str(seen)))
    if not good:
        sys.exit(1)


def main(argv):
    if len(argv) > 1:
        print(USAGE)
        return 2
    pad = create()
    try:
        event, js = nodes()
        send(pad, (1, 0x13d, 1))
        other, stick = (os.open(p, os.O_RDONLY | os.O_NONBLOCK) for p in (event, js))
        proc = subprocess.Popen(["python3", "-I", READER, event], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
        os.set_blocking(proc.stdout.fileno(), False)
        time.sleep(0.5)
        theirs = js_events(drain(stick))
        for code, (lo, hi, _) in AXES.items():
            for value in (hi, hi // 3, lo, (hi + lo) // 2, lo):
                send(pad, (3, code, value))
            if code not in (2, 5):
                send(pad, (3, code, 0))
        send(pad, (1, 0x130, 1))
        send(pad, (1, 0x130, 0))
        mine, words = reader_events(drain(proc.stdout.fileno()))
        theirs += js_events(drain(stick))
        check("while a button is held the pad is not taken", words == [], words)
        check(f"same events as joydev ({len(theirs)})", mine == theirs and len(theirs) > 30, (mine, theirs))
        check("another program hears the pad", drain(other) != b"")

        send(pad, (1, 0x13d, 0))
        mine, words = reader_events(drain(proc.stdout.fileno()))
        check("taken once everything is let go", words == ["grabbed"] and mine == [(0, 0, 1, 9)], (mine, words))
        drain(other), drain(stick)
        send(pad, (1, 0x130, 1), (3, 0, 32767))
        send(pad, (1, 0x130, 0), (3, 0, 0))
        mine, _ = reader_events(drain(proc.stdout.fileno()))
        check("the tester hears it", len(mine) == 4, mine)
        check("nobody else does", drain(other) == b"" and drain(stick) == b"")
        second = subprocess.run(["python3", "-I", READER, event], stdin=subprocess.PIPE, capture_output=True, check=False)
        check("a second taker is told busy", second.returncode == 3 and b"busy" in second.stdout, second)

        proc.stdin.close()
        check("ends with its owner", proc.wait(5) == 0)
        send(pad, (1, 0x130, 1))
        send(pad, (1, 0x130, 0))
        check("then the pad is everyone's again", drain(other) != b"" and drain(stick) != b"")
    finally:
        fcntl.ioctl(pad, UI_DEV_DESTROY)
        os.close(pad)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
