#!/usr/bin/env python3
# Reactive RGB (docs/6.152-rgb-reactive.md): one connection to OpenRGB's SDK server, colours streamed to the
# devices already in Direct mode — instead of a new `openrgb` client per frame. Reads lines from stdin,
# "<index>:<leds>:<RRGGBB> …" (lib/rgbreact.js line), and sends each device an UpdateLEDs with that colour on
# every LED. Bad words are skipped; the end of stdin (the shell stopping it) ends it. Started by the shell with
# --pdeathsig: ends with it.
#   rgb-direct.py [HOST [PORT]]      (127.0.0.1 6742)
#   rgb-direct.py --read INDEX LEDS [HOST [PORT]]   the colours the server holds for a device, one RRGGBB per
#                                                   LED (checks: docs/6.152-rgb-reactive.md)
import re
import socket
import struct
import sys

REQUEST_CONTROLLER_DATA = 1
SET_CLIENT_NAME = 50
UPDATE_LEDS = 1050
WORD = re.compile(r"^(\d{1,4}):(\d{1,5}):([0-9A-Fa-f]{6})$")


def packet(dev, pid, data):
    return b"ORGB" + struct.pack("<III", dev, pid, len(data)) + data


def update_leds(dev, leds, rgb):
    r, g, b = (int(rgb[i:i + 2], 16) for i in (0, 2, 4))
    body = struct.pack("<H", leds) + bytes((r, g, b, 0)) * leds
    return packet(dev, UPDATE_LEDS, struct.pack("<I", 4 + len(body)) + body)


def recv_exact(sock, n):
    buf = b""
    while len(buf) < n:
        part = sock.recv(n - len(buf))
        if not part:
            raise OSError("connection closed")
        buf += part
    return buf


# the controller's data ends with its colours: <count u16> then R G B 0 per LED
def read(sock, dev, leds):
    sock.sendall(packet(dev, REQUEST_CONTROLLER_DATA, b""))
    head = recv_exact(sock, 16)
    size = struct.unpack("<I", head[12:16])[0]
    data = recv_exact(sock, size)
    tail = data[-4 * leds:]
    print(" ".join("%02X%02X%02X" % (tail[i], tail[i + 1], tail[i + 2]) for i in range(0, len(tail), 4)))


def main():
    args = sys.argv[1:]
    reading = None
    if args[:1] == ["--read"]:
        reading = (int(args[1]), int(args[2]))
        args = args[3:]
    host = args[0] if len(args) > 0 else "127.0.0.1"
    port = int(args[1]) if len(args) > 1 else 6742
    try:
        sock = socket.create_connection((host, port), timeout=3)
    except OSError as e:
        print("rgb-direct: no OpenRGB server: %s" % e, file=sys.stderr)
        sys.exit(2)
    sock.sendall(packet(0, SET_CLIENT_NAME, b"sell-shell\0"))
    if reading:
        read(sock, *reading)
        return
    sock.settimeout(None)
    for line in sys.stdin:
        out = b""
        for w in line.split():
            m = WORD.match(w)
            if m and int(m.group(2)) > 0:
                out += update_leds(int(m.group(1)), int(m.group(2)), m.group(3))
        if out:
            try:
                sock.sendall(out)
            except OSError as e:
                print("rgb-direct: %s" % e, file=sys.stderr)
                sys.exit(1)
    sock.close()


if __name__ == "__main__":
    main()
