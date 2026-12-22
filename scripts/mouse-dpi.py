#!/usr/bin/env python3
import os
import re
import select
import sys

USAGE = """6.168: the mouse's own DPI button, for the mouse tester (docs/6.168-mouse-dpi-button.md) — python3 only.

  mouse-dpi.py [SYS DEV]      (default /sys/class/hidraw /dev; other folders: tests only)

The mouse changes its speed by itself, so no button event reaches the desktop. A Razer mouse tells the
new speed in its own HID report (05 02 <x> <y>, big endian); this only reads it, nothing is sent or taken.
stdout: "none" (no such mouse, exit 2), "denied" (no right to read it, exit 3), else "ready", then
"dpi X Y" at every change. Ends when stdin or the mouse goes."""

RAZER = re.compile(r"^HID_ID=[0-9A-F]{4}:0*1532:", re.M | re.I)
SPEED_REPORT = bytes.fromhex("05010900a1018505")
HIGHEST = 100000


def nodes(sysdir):
    found = []
    try:
        names = sorted(os.listdir(sysdir))
    except OSError:
        return found
    for name in names:
        device = os.path.join(sysdir, name, "device")
        try:
            with open(os.path.join(device, "uevent"), encoding="utf-8", errors="replace") as f:
                razer = RAZER.search(f.read())
            with open(os.path.join(device, "report_descriptor"), "rb") as f:
                speaks = SPEED_REPORT in f.read()
        except OSError:
            continue
        if razer and speaks:
            found.append(name)
    return found


def speed(report):
    if len(report) < 6 or report[0] != 5 or report[1] != 2:
        return None
    x, y = int.from_bytes(report[2:4], "big"), int.from_bytes(report[4:6], "big")
    return (x, y) if 0 < x <= HIGHEST and 0 < y <= HIGHEST else None


def main(args):
    if len(args) not in (0, 2) or any(a.startswith("-") for a in args):
        print(USAGE, file=sys.stderr)
        return 64
    sysdir, devdir = args or ("/sys/class/hidraw", "/dev")
    names = nodes(sysdir)
    if not names:
        print("none", flush=True)
        return 2
    mice = []
    for name in names:
        try:
            mice.append(os.open(os.path.join(devdir, name), os.O_RDONLY | os.O_NONBLOCK | os.O_CLOEXEC))
        except OSError:
            continue
    if not mice:
        print("denied", flush=True)
        return 3
    print("ready", flush=True)
    while mice:
        for fd in select.select([0, *mice], [], [])[0]:
            try:
                data = os.read(fd, 64)
            except BlockingIOError:
                continue
            except OSError:
                data = b""
            if not data:
                if fd == 0:
                    return 0
                mice.remove(fd)
                continue
            found = speed(data) if fd else None
            if found:
                print("dpi", *found, flush=True)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (KeyboardInterrupt, BrokenPipeError):
        sys.exit(0)
