#!/usr/bin/env python3
"""6.144.3: rumble a gamepad once (docs/6.144.3-gamepad-rumble.md) — evdev force feedback, no
third-party module.

  pad-rumble.py /dev/input/eventN [ms] [strong] [weak]     ms 50–3000 (500), magnitudes 0–65535
  pad-rumble.py --dry [ms] [strong] [weak]                 print the effect bytes and ioctl numbers (tests)

Uploads an FF_RUMBLE effect (EVIOCSFF), plays it (an EV_FF event), waits, removes it (EVIOCRMFF).
The logged-in user can write the pad's event node (udev uaccess)."""
import fcntl
import os
import struct
import sys
import time

EV_FF = 0x15
FF_RUMBLE = 0x50
# struct ff_effect on 64-bit Linux: type, id, direction, trigger {button, interval},
# replay {length, delay}, 2 bytes padding, then the 32-byte union (rumble: strong, weak)
EFFECT = "<HhHHHHH2x2H28x"
EFFECT_SIZE = struct.calcsize(EFFECT)          # 48


def ioc_w(nr, size):
    return (1 << 30) | (size << 16) | (ord("E") << 8) | nr


EVIOCSFF = ioc_w(0x80, EFFECT_SIZE)
EVIOCRMFF = ioc_w(0x81, 4)


def clamp(v, lo, hi, default):
    try:
        return max(lo, min(hi, int(v)))
    except (TypeError, ValueError):
        return default


def effect(ms, strong, weak, eid=-1):
    return struct.pack(EFFECT, FF_RUMBLE, eid, 0, 0, 0, ms, 0, strong, weak)


def main(argv):
    if len(argv) < 2:
        print(__doc__, file=sys.stderr)
        return 2
    ms = clamp(argv[2] if len(argv) > 2 else None, 50, 3000, 500)
    strong = clamp(argv[3] if len(argv) > 3 else None, 0, 65535, 0xC000)
    weak = clamp(argv[4] if len(argv) > 4 else None, 0, 65535, 0xC000)
    if argv[1] == "--dry":
        print(EFFECT_SIZE, hex(EVIOCSFF), hex(EVIOCRMFF), effect(ms, strong, weak).hex())
        return 0
    dev = argv[1]
    if not (dev.startswith("/dev/input/event") and dev[16:].isdigit()):
        print("not an event device: " + dev, file=sys.stderr)
        return 2
    fd = os.open(dev, os.O_RDWR)
    try:
        buf = bytearray(effect(ms, strong, weak))
        fcntl.ioctl(fd, EVIOCSFF, buf, True)
        eid = struct.unpack_from("<h", buf, 2)[0]
        os.write(fd, struct.pack("<qqHHi", 0, 0, EV_FF, eid, 1))
        time.sleep(ms / 1000 + 0.05)
        fcntl.ioctl(fd, EVIOCRMFF, eid)
    finally:
        os.close(fd)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
