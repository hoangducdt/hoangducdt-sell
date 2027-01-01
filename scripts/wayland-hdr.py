#!/usr/bin/env python3
import os
import socket
import struct
import sys

COLOUR = ("wp_color_manager_v1", "xx_color_manager_v4", "frog_color_management_factory_v1")
DISPLAY, REGISTRY, CALLBACK = 1, 2, 3


def globals_of(link):
    link.sendall(struct.pack("=IHHI", DISPLAY, 1, 12, REGISTRY) + struct.pack("=IHHI", DISPLAY, 0, 12, CALLBACK))
    data, names = b"", []
    while True:
        more = link.recv(65536)
        if not more:
            raise ConnectionError
        data += more
        while len(data) >= 8:
            who, what, size = struct.unpack("=IHH", data[:8])
            if size < 8:
                raise ConnectionError
            if len(data) < size:
                break
            body, data = data[8:size], data[size:]
            if who == CALLBACK:
                return names
            if who == REGISTRY and what == 0 and len(body) >= 8:
                length = struct.unpack("=I", body[4:8])[0]
                names.append(body[8:8 + length - 1].decode("ascii", "replace"))


def main():
    where = os.path.join(os.environ.get("XDG_RUNTIME_DIR", ""), os.environ.get("WAYLAND_DISPLAY") or "wayland-0")
    try:
        with socket.socket(socket.AF_UNIX) as link:
            link.settimeout(1)
            link.connect(where)
            names = globals_of(link)
    except OSError:
        return 2
    return 0 if any(n in COLOUR for n in names) else 1


sys.exit(main())
