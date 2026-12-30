#!/usr/bin/env python3
import os
import socket
import struct
import sys
import time

USAGE = """An input method for tests, in a nested session only (docs/6.174.2-text-editor-core.md).
  ime-fake.py [p TEXT | c TEXT | d BYTES | w MS | s]…
p shows text being composed, c commits text, d deletes that many bytes before the caret, w waits, s prints the text around the caret."""


class Wire:
    def __init__(self):
        name = os.environ["WAYLAND_DISPLAY"]
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.connect(name if name.startswith("/") else os.path.join(os.environ["XDG_RUNTIME_DIR"], name))
        self.sock.settimeout(0.2)
        self.data = b""
        self.found = {}
        self.dones = 0
        self.active = False
        self.around = ("", 0)
        self.last = 1
        self.method = 0

    def fresh(self):
        self.last += 1
        return self.last

    def send(self, thing, op, body=b""):
        self.sock.sendall(struct.pack("=IHH", thing, op, len(body) + 8) + body)

    @staticmethod
    def text(value):
        raw = value.encode() + b"\0"
        return struct.pack("=I", len(raw)) + raw + b"\0" * (-len(raw) % 4)

    @staticmethod
    def read_text(body, at):
        size = struct.unpack_from("=I", body, at)[0]
        return body[at + 4 : at + 3 + size].decode(), at + 4 + size + (-size % 4)

    def listen(self, seconds):
        end = time.time() + seconds
        while time.time() < end:
            try:
                got = self.sock.recv(65536)
            except socket.timeout:
                continue
            if not got:
                sys.exit("the compositor closed the connection")
            self.data += got
            while len(self.data) >= 8:
                thing, op, size = struct.unpack_from("=IHH", self.data)
                if len(self.data) < size:
                    break
                self.event(thing, op, self.data[8:size])
                self.data = self.data[size:]

    def event(self, thing, op, body):
        if thing == 1 and op == 0:
            sys.exit("protocol error: " + self.read_text(body, 8)[0])
        if thing == 2 and op == 0:
            name = struct.unpack_from("=I", body)[0]
            kind, at = self.read_text(body, 4)
            self.found[kind] = (name, struct.unpack_from("=I", body, at)[0])
        if thing == self.method and thing:
            if op == 0:
                self.active = True
            elif op == 1:
                self.active = False
            elif op == 2:
                value, at = self.read_text(body, 0)
                self.around = (value, struct.unpack_from("=I", body, at)[0])
            elif op == 5:
                self.dones += 1
            elif op == 6:
                sys.exit("another input method is running")

    def bind(self, kind):
        name, version = self.found[kind]
        new = self.fresh()
        self.send(2, 0, struct.pack("=I", name) + self.text(kind) + struct.pack("=II", 1, new))
        return new


def main(args):
    if not args or args[0] in ("-h", "--help"):
        print(USAGE)
        return
    if "hoangducdt-nested" not in os.environ.get("XDG_RUNTIME_DIR", ""):
        sys.exit("only in a nested session: eval \"$(scripts/dev-nested.sh --env)\"")
    w = Wire()
    w.send(1, 1, struct.pack("=I", w.fresh()))
    w.listen(0.3)
    seat = w.bind("wl_seat")
    manager = w.bind("zwp_input_method_manager_v2")
    w.method = w.fresh()
    w.send(manager, 0, struct.pack("=II", seat, w.method))
    w.listen(0.5)
    if not w.active:
        sys.exit("no text field has the focus")
    i = 0
    while i < len(args):
        what = args[i]
        i += 1
        if what == "s":
            print(w.around[0], w.around[1])
            continue
        value = args[i]
        i += 1
        if what == "w":
            w.listen(int(value) / 1000)
            continue
        if what == "p":
            end = len(value.encode())
            w.send(w.method, 1, w.text(value) + struct.pack("=ii", end, end))
        elif what == "c":
            w.send(w.method, 0, w.text(value))
        elif what == "d":
            w.send(w.method, 2, struct.pack("=II", int(value), 0))
            if i < len(args) and args[i] == "c":
                w.send(w.method, 0, w.text(args[i + 1]))
                i += 2
        else:
            sys.exit("unknown: " + what)
        w.send(w.method, 3, struct.pack("=I", w.dones))
        w.listen(0.25)


main(sys.argv[1:])
