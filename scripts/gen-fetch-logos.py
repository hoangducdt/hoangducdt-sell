#!/usr/bin/env python3
"""Animated fastfetch logos in the shell's style, drawn from scratch in the theme's colours: each frame
is an SVG (rounded Material 3 shapes, the shell's own motifs), joined into a looping GIF by ImageMagick,
on a transparent background (kitty's background_opacity shows through).
    python3 -I scripts/gen-fetch-logos.py <out dir> <primary> <secondary> <tertiary> <surface>
Writes <out dir>/<name>.gif; nothing but python3 + magick.
Besides the shell's own shapes: the CachyOS and niri logos (assets/logos/, see CREDITS.md) in their own
colours, each on its own (floating, a light sweeping across). GIF, because it is what `kitten icat` (the
fastfetch logo type kitty-icat) animates right: an animated WebP is drawn with each frame over the last
one, an APNG not at all (kitty 0.51, checked 2026-12-06). GIF alpha is on/off, so no shape is
see-through: the dim tones are solid colours mixed with the surface colour.
"""
import base64
import fcntl
import math
import os
import shutil
import subprocess
import sys
import tempfile

VERSION = "3"    # bump when a logo changes: logos made by an older version are drawn again
S = 240          # drawing size (the shapes' coordinates)
PX = 600         # frame size (px): about twice what kitty shows (36×18 cells), so it is scaled down — smooth
N = 48           # frames per loop
FPS = 24
C = S / 2


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def mix(a, b, t):
    x, y = rgb(a), rgb(b)
    return "#%02x%02x%02x" % tuple(round(x[i] + (y[i] - x[i]) * t) for i in range(3))


def svg(body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{PX}" height="{PX}" viewBox="0 0 {S} {S}">{body}</svg>'


def path(pts, close=True):
    d = "M" + " L".join(f"{x:.2f},{y:.2f}" for x, y in pts)
    return d + (" Z" if close else "")


# --- the logos: f(frame phase 0..1, colours) -> svg body ----------------------------------------

def orbit(ph, p, s, t, bg):
    """The network popup's orbit: a core and three tilted rings, each with a moon (1, 2, 3 turns a loop)."""
    out = []
    rings = [(96, 34, -25, p, 1), (82, 30, 35, s, -2), (66, 24, 90, t, 3)]
    for rx, ry, rot, col, _speed in rings:
        out.append(f'<ellipse cx="{C}" cy="{C}" rx="{rx}" ry="{ry}" transform="rotate({rot} {C} {C})" '
                   f'fill="none" stroke="{mix(col, bg, 0.55)}" stroke-width="5"/>')
    breathe = 1 + 0.06 * math.sin(2 * math.pi * ph)
    out.append(f'<circle cx="{C}" cy="{C}" r="{30 * breathe:.2f}" fill="{mix(p, bg, 0.6)}"/>')
    out.append(f'<circle cx="{C}" cy="{C}" r="{20 * breathe:.2f}" fill="{p}"/>')
    for rx, ry, rot, col, speed in rings:
        a = 2 * math.pi * ph * speed
        x, y = rx * math.cos(a), ry * math.sin(a)
        r = math.radians(rot)
        X, Y = C + x * math.cos(r) - y * math.sin(r), C + x * math.sin(r) + y * math.cos(r)
        out.append(f'<circle cx="{X:.2f}" cy="{Y:.2f}" r="11" fill="{col}"/>')
    return "".join(out)


def wave(ph, p, s, t, bg):
    """The wave ring (WaveStroke): rings whose radius ripples, turning against each other."""
    out = []
    for _k, (r0, amp, waves, col, w, sp) in enumerate([(92, 7, 8, t, 6, -1), (72, 8, 6, s, 7, 2), (50, 6, 5, p, 9, -3)]):
        pts = []
        for i in range(181):
            a = 2 * math.pi * i / 180
            r = r0 + amp * math.sin(waves * a + 2 * math.pi * ph * sp)
            pts.append((C + r * math.cos(a), C + r * math.sin(a)))
        out.append(f'<path d="{path(pts)}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linejoin="round"/>')
    out.append(f'<circle cx="{C}" cy="{C}" r="{16 + 4 * math.sin(2 * math.pi * ph):.2f}" fill="{p}"/>')
    return "".join(out)


def bars(ph, p, s, t, bg):
    """The visualiser: rounded pills bouncing, colour running primary → tertiary."""
    out, n, w, gap = [], 7, 20, 10
    x0 = C - (n * w + (n - 1) * gap) / 2
    for i in range(n):
        h = 40 + 110 * (0.5 + 0.5 * math.sin(2 * math.pi * (ph * (1 + i % 3) + i / n)))
        col = mix(p, t, i / (n - 1))
        out.append(f'<rect x="{x0 + i * (w + gap):.2f}" y="{C - h / 2:.2f}" width="{w}" height="{h:.2f}" rx="{w / 2}" fill="{col}"/>')
    return "".join(out)


def cookie(ph, p, s, t, bg):
    """Material 3 Expressive shapes: a scalloped 'cookie' turning and breathing, a softer one inside."""
    def shape(r, lobes, depth, rot):
        pts = []
        for i in range(241):
            a = 2 * math.pi * i / 240
            rr = r * (1 + depth * math.cos(lobes * (a - rot)))
            pts.append((C + rr * math.cos(a), C + rr * math.sin(a)))
        return path(pts)
    b = math.sin(2 * math.pi * ph)
    out = [f'<path d="{shape(92, 9, 0.07 + 0.02 * b, 2 * math.pi * ph / 9)}" fill="{mix(p, bg, 0.6)}"/>',
           f'<path d="{shape(74, 9, 0.08, -2 * math.pi * ph / 9)}" fill="{p}"/>',
           f'<path d="{shape(34 + 3 * b, 4, 0.12, 2 * math.pi * ph / 4)}" fill="{t}"/>',
           f'<circle cx="{C}" cy="{C}" r="9" fill="{s}"/>']
    return "".join(out)


def brand(uri):
    """A logo (data: URI) on its own: floating, breathing, a light sweeping across it once a loop."""
    def draw(ph, p, s, t, bg):
        w = 2 * math.pi * ph
        z = 196 * (1 + 0.03 * math.sin(w))
        x, y = C - z / 2, C - z / 2 + 7 * math.sin(w)
        img = f'<image href="{uri}" x="{x:.2f}" y="{y:.2f}" width="{z:.2f}" height="{z:.2f}"/>'
        # the sweep: a slanted white band crossing in the first half of the loop, only on the logo
        bx = -120 + 480 * min(1.0, ph * 2)
        return (f'<defs><mask id="m" mask-type="alpha">{img}</mask></defs>{img}'
                f'<g mask="url(#m)"><rect x="{bx:.2f}" y="-60" width="46" height="360" fill="#ffffff" '
                f'fill-opacity="0.35" transform="rotate(20 {C} {C})"/></g>')
    return draw


BRANDS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "logos")


def sources():
    """name -> data: URI of the distro / compositor logos (assets/logos/*.svg)."""
    found = {}
    for name in ("cachyos", "niri"):
        try:
            with open(os.path.join(BRANDS, name + ".svg"), "rb") as fh:
                data = fh.read()
        except OSError:
            continue
        if b"<svg" in data[:4096]:
            found[name] = "data:image/svg+xml;base64," + base64.b64encode(data).decode()
    return found


LOGOS = {"orbit": orbit, "wave": wave, "bars": bars, "cookie": cookie}


def main():
    if len(sys.argv) < 6:
        sys.exit(__doc__)
    out, p, s, t, bg = sys.argv[1:6]
    for c in (p, s, t, bg):
        if len(c) != 7 or c[0] != "#" or any(ch not in "0123456789abcdefABCDEF" for ch in c[1:]):
            sys.exit(f"not a colour: {c}")
    # already made in these colours (by this version of the logos): nothing to do
    os.makedirs(out, exist_ok=True)
    logos = dict(LOGOS)
    for name, uri in sources().items():
        logos[name] = brand(uri)
    key = " ".join([VERSION, p, s, t, bg, *sorted(logos)]).lower()
    stamp = os.path.join(out, ".colors")
    # one run at a time per folder (a shell reloading while its run still draws, a second shell): two
    # runs wrote the same partial file and one magick failed. The second waits, then finds them made.
    lock = open(os.path.join(out, ".lock"), "a")
    fcntl.flock(lock, fcntl.LOCK_EX)
    try:
        with open(stamp) as fh:
            if fh.read().strip() == key and all(os.path.exists(os.path.join(out, n + ".gif")) for n in logos):
                print("up to date:", out)
                return
    except OSError:
        pass
    magick = shutil.which("magick")
    if not magick:
        sys.exit("needs ImageMagick (magick)")
    # SVG through librsvg (else ImageMagick's own renderer), never its Inkscape delegate: 288 Inkscape runs,
    # each rewriting the user's recently-used.xbel — the shell's DesktopEntries, watching ~/.local/share,
    # then read every .desktop file again each time (audit 6.160.8 P5-5); librsvg is ~80× faster too
    formats = subprocess.run([magick, "-list", "format"], capture_output=True, text=True).stdout
    reader = "rsvg:" if any(line.split()[:1] == ["RSVG*"] or line.split()[:1] == ["RSVG"] for line in formats.splitlines()) \
        else "msvg:"
    with tempfile.TemporaryDirectory() as tmp:
        # (and whatever magick starts writes its data in tmp, not the user's)
        env = {**os.environ, "XDG_DATA_HOME": os.path.join(tmp, "data")}
        for name, draw in logos.items():
            frames = []
            for i in range(N):
                f = os.path.join(tmp, f"{name}-{i:03d}.svg")
                with open(f, "w") as fh:
                    fh.write(svg(draw(i / N, p, s, t, bg)))
                frames.append(reader + f)
            dst = os.path.join(out, name + ".gif")
            part = dst + f".{os.getpid()}.part.gif"
            # (+dither: a dithered gradient crawls from frame to frame; -loop 3: played a few times, then
            # still — not redrawn forever in every terminal that shows it, audit 7 R5#F8)
            try:
                subprocess.run([magick, "-background", "none", "-delay", f"1x{FPS}", "-dispose", "Background",
                                *frames, "+dither", "-loop", "3", part], check=True, env=env)
                os.replace(part, dst)
            finally:
                if os.path.exists(part):
                    os.remove(part)
    with open(stamp, "w") as fh:
        fh.write(key + "\n")
    print("wrote", len(logos), "logos to", out)


if __name__ == "__main__":
    main()
