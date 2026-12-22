#!/usr/bin/env python3
import errno
import fcntl
import importlib.util
import os
import select
import struct
import sys
import time

USAGE = """6.163: read a gamepad for the tester, alone (docs/6.163-gamepad-test-exclusive.md) — python3 only.

  pad-read.py /dev/input/eventN

Takes the pad for itself (EVIOCGRAB) once nothing on it is held, so Steam, games and the shell stop
receiving it; the kernel gives it back when this process ends, however it ends.
stdout: "grabbed" once taken, "busy" (exit 3) when another program holds it, and every event as the
8 decimal bytes of a joydev js_event, numbered and scaled as /dev/input/jsN does.
stdin: "rumble MS STRONG WEAK" (the kernel drops rumble sent by anyone else meanwhile); end of file ends it."""

EV_SYN, EV_KEY, EV_ABS, EV_FF = 0, 1, 3, 0x15
SYN_DROPPED = 3
KEY_MAX, ABS_MAX = 0x2ff, 0x3f
BTN_MISC, BTN_JOYSTICK = 0x100, 0x120
GAS, BRAKE, RX, RY = 9, 10, 3, 4
EVENT = struct.Struct("@llHHi")
JS_BUTTON, JS_AXIS, JS_INIT = 1, 2, 0x80
FULL = 32767
REST = FULL * 0.35


def ioc(direction, nr, size):
    return (direction << 30) | (size << 16) | (ord("E") << 8) | nr


EVIOCGRAB = ioc(1, 0x90, 4)
EVIOCSCLOCKID = ioc(1, 0xA0, 4)


def sibling(name):
    sys.dont_write_bytecode = True
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), name)
    spec = importlib.util.spec_from_file_location("sibling", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def bits(raw):
    return [i for i in range(len(raw) * 8) if raw[i // 8] >> (i % 8) & 1]


def button_order(keys):
    return [k for k in keys if k >= BTN_JOYSTICK] + [k for k in keys if BTN_MISC <= k < BTN_JOYSTICK]


def scale(value, lo, hi, flat):
    span = int((hi - lo) / 2) - 2 * flat
    if span:
        middle = int((hi + lo) / 2)
        if value > middle + flat:
            value = ((1 << 29) // span * (value - middle - flat)) >> 14
        elif value < middle - flat:
            value = ((1 << 29) // span * (value - middle + flat)) >> 14
        else:
            value = 0
    return max(-FULL, min(FULL, value))


def at_rest(held, axes):
    triggers = {GAS, BRAKE} | ({2, 5} if RX in axes and RY in axes else set())
    return not held and all(v < REST - FULL if code in triggers else abs(v) < REST for code, v in axes.items())


def js_line(ms, value, kind, number):
    return " ".join(map(str, struct.pack("<IhBB", ms & 0xffffffff, value, kind, number)))


class Pad:
    def __init__(self, fd):
        self.fd = fd
        fcntl.ioctl(fd, EVIOCSCLOCKID, struct.pack("i", time.CLOCK_MONOTONIC))
        self.buttons = button_order(self.query(0x20 + EV_KEY, KEY_MAX))
        self.codes = self.query(0x20 + EV_ABS, ABS_MAX)
        self.held, self.axes = set(), {}

    def query(self, nr, top):
        size = top // 8 + 1
        return bits(fcntl.ioctl(self.fd, ioc(2, nr, size), bytes(size)))

    def absinfo(self, code):
        return struct.unpack("6i", fcntl.ioctl(self.fd, ioc(2, 0x40 + code, 24), bytes(24)))

    def snapshot(self, ms):
        self.held = set(self.query(0x18, KEY_MAX)) & set(self.buttons)
        self.info = {c: self.absinfo(c) for c in self.codes}
        self.axes = {c: self.scaled(c, i[0]) for c, i in self.info.items()}
        return [js_line(ms, int(b in self.held), JS_BUTTON | JS_INIT, n) for n, b in enumerate(self.buttons)] \
            + [js_line(ms, self.axes[c], JS_AXIS | JS_INIT, n) for n, c in enumerate(self.codes)]

    def scaled(self, code, value):
        _, lo, hi, _, flat, _ = self.info[code]
        return scale(value, lo, hi, flat)

    def step(self, ms, kind, code, value):
        if kind == EV_SYN and code == SYN_DROPPED:
            return self.snapshot(ms)
        if kind == EV_KEY and code in self.buttons and value != 2:
            (self.held.add if value else self.held.discard)(code)
            return [js_line(ms, int(bool(value)), JS_BUTTON, self.buttons.index(code))]
        if kind == EV_ABS and code in self.axes:
            v = self.scaled(code, value)
            if v != self.axes[code]:
                self.axes[code] = v
                return [js_line(ms, v, JS_AXIS, self.codes.index(code))]
        return []


class Rumble:
    def __init__(self, fd):
        self.fd, self.lib, self.eid, self.until = fd, sibling("pad-rumble.py"), None, None

    def play(self, args):
        self.stop()
        ms = self.lib.clamp(args[0] if args else None, 50, 3000, 500)
        strong, weak = (self.lib.clamp(args[i] if len(args) > i else None, 0, 65535, 0xC000) for i in (1, 2))
        buf = bytearray(self.lib.effect(ms, strong, weak))
        try:
            fcntl.ioctl(self.fd, self.lib.EVIOCSFF, buf, True)
            self.eid = struct.unpack_from("<h", buf, 2)[0]
            os.write(self.fd, EVENT.pack(0, 0, EV_FF, self.eid, 1))
        except OSError as e:
            print("rumble: " + str(e), file=sys.stderr)
        self.until = time.monotonic() + ms / 1000 + 0.05

    def stop(self):
        if self.eid is not None:
            try:
                fcntl.ioctl(self.fd, self.lib.EVIOCRMFF, self.eid)
            except OSError as e:
                print("rumble: " + str(e), file=sys.stderr)
        self.eid = self.until = None

    def wait(self):
        return None if self.until is None else max(0, self.until - time.monotonic())


def take(fd):
    for left in range(9, -1, -1):
        try:
            fcntl.ioctl(fd, EVIOCGRAB, 1)
            return True
        except OSError as e:
            if e.errno != errno.EBUSY:
                raise
            if left:
                time.sleep(0.1)
    return False


def run(fd):
    pad, rumble, grabbed, typed = Pad(fd), Rumble(fd), False, b""
    lines = pad.snapshot(int(time.monotonic() * 1000))
    while True:
        if not grabbed and at_rest(pad.held, pad.axes):
            if not take(fd):
                print("busy", flush=True)
                return 3
            pad.snapshot(0)
            grabbed = at_rest(pad.held, pad.axes)
            if grabbed:
                lines.append("grabbed")
            else:
                fcntl.ioctl(fd, EVIOCGRAB, 0)
        if lines:
            print("\n".join(lines), flush=True)
        lines = []
        ready = select.select([fd, 0], [], [], rumble.wait())[0]
        if rumble.wait() == 0:
            rumble.stop()
        if 0 in ready:
            data = os.read(0, 4096)
            if not data:
                return 0
            *commands, typed = (typed + data).split(b"\n")
            for command in commands:
                words = command.decode("ascii", "replace").split()
                if words[:1] == ["rumble"]:
                    rumble.play(words[1:])
        if fd in ready:
            for sec, usec, kind, code, value in EVENT.iter_unpack(os.read(fd, EVENT.size * 64)):
                lines += pad.step(sec * 1000 + usec // 1000, kind, code, value)


def main(argv):
    if len(argv) != 2:
        print(USAGE, file=sys.stderr)
        return 2
    dev = argv[1]
    if not (dev.startswith("/dev/input/event") and dev[16:].isdigit()):
        print("not an event device: " + dev, file=sys.stderr)
        return 2
    try:
        fd = os.open(dev, os.O_RDWR)
    except OSError as e:
        print(e, file=sys.stderr)
        return 1
    try:
        return run(fd)
    except OSError as e:
        print(e, file=sys.stderr)
        return 1
    finally:
        os.close(fd)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
