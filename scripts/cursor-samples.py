#!/usr/bin/env python3
"""Pictures of each installed cursor theme's cursors, for the Settings preview.

    cursor-samples.py <out-dir>

Reads the Xcursor files (pointer, hand, text, busy) of every theme in ~/.icons,
~/.local/share/icons and /usr/share/icons, writes <out-dir>/<theme>/<name>.png (the image
closest to 48 px) and prints "<theme>\\t<name>\\t<png>" lines. Pure Python (zlib for PNG)."""
import os
import struct
import sys
import zlib

NAMES = {"pointer": ["left_ptr", "default", "arrow"], "hand": ["hand2", "pointer", "pointing_hand"],
         "text": ["xterm", "text", "ibeam"], "busy": ["watch", "wait", "left_ptr_watch"]}
IMAGE = 0xFFFD0002


def read_xcursor(path, want=48):
    """→ (width, height, ARGB pixels as bytes) of the image nearest `want`, or None."""
    with open(path, "rb") as f:
        data = f.read()
    if data[:4] != b"Xcur":
        return None
    hdr, _ver, ntoc = struct.unpack_from("<III", data, 4)
    best = None
    for i in range(ntoc):
        typ, size, pos = struct.unpack_from("<III", data, hdr + i * 12)
        if typ == IMAGE and (best is None or abs(size - want) < abs(best[0] - want)):
            best = (size, pos)
    if best is None:
        return None
    pos = best[1]
    _hlen, _t, _s, _v, w, h, _xh, _yh, _d = struct.unpack_from("<IIIIIIIII", data, pos)
    px = data[pos + 36: pos + 36 + w * h * 4]
    return w, h, px


def write_png(path, w, h, argb):
    rows = bytearray()
    for y in range(h):
        rows.append(0)
        for x in range(w):
            b, g, r, a = argb[(y * w + x) * 4: (y * w + x) * 4 + 4]   # little-endian ARGB = BGRA bytes
            # premultiplied → straight alpha
            if 0 < a < 255:
                r, g, b = (min(255, c * 255 // a) for c in (r, g, b))
            rows += bytes((r, g, b, a))

    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) \
        + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def main():
    out = sys.argv[1]
    home = os.path.expanduser("~")
    seen = set()
    for base in (home + "/.icons", home + "/.local/share/icons", "/usr/share/icons"):
        if not os.path.isdir(base):
            continue
        for theme in sorted(os.listdir(base)):
            cdir = os.path.join(base, theme, "cursors")
            if theme in seen or not os.path.isdir(cdir):
                continue
            seen.add(theme)
            for name, files in NAMES.items():
                for fn in files:
                    p = os.path.join(cdir, fn)
                    if not os.path.exists(p):
                        continue
                    try:
                        img = read_xcursor(p)
                    except (OSError, struct.error):
                        img = None
                    if not img:
                        continue
                    dst = os.path.join(out, theme)
                    os.makedirs(dst, exist_ok=True)
                    png = os.path.join(dst, name + ".png")
                    if not os.path.exists(png) or os.path.getmtime(png) < os.path.getmtime(p):
                        write_png(png, *img)
                    print("%s\t%s\t%s" % (theme, name, png))
                    break


if __name__ == "__main__":
    main()
