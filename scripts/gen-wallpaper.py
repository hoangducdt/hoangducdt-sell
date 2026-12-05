#!/usr/bin/env python3
"""Paint an original wallpaper from scratch (no photo or third-party art): a dusk sky, a glowing sun,
stars and layered mountain ridges fading into haze. Deterministic for a given seed. Used for the README
screenshots (scripts/readme-shots.sh) so they carry no one else's image. Needs numpy + Pillow.
    python3 scripts/gen-wallpaper.py out.jpg [width height seed]
"""
import sys

import numpy as np
from PIL import Image, ImageFilter


def ridge(xs, rng, base, amp, octaves=6):
    """A mountain skyline: summed sines of rising frequency, random phases."""
    y = np.zeros_like(xs)
    a, f = amp, 1.5
    for _ in range(octaves):
        y += a * np.sin(xs * f * 2 * np.pi + rng.uniform(0, 2 * np.pi))
        y += a * 0.5 * np.abs(np.sin(xs * f * 3.1 * np.pi + rng.uniform(0, 2 * np.pi)))
        a *= 0.5
        f *= 2.1
    return base - y


def main():
    out = sys.argv[1]
    W = int(sys.argv[2]) if len(sys.argv) > 2 else 3840
    H = int(sys.argv[3]) if len(sys.argv) > 3 else 1620
    rng = np.random.default_rng(int(sys.argv[4]) if len(sys.argv) > 4 else 7)
    yy = np.linspace(0, 1, H)[:, None]
    xs = np.linspace(0, 1, W)

    # sky: deep indigo at the top → violet → warm rose at the horizon
    stops = np.array([[10, 8, 30], [42, 24, 88], [120, 60, 140], [236, 140, 140]], float)
    pos = np.array([0.0, 0.35, 0.62, 0.8])
    t = np.clip(yy, 0, 0.8)
    sky = np.stack([np.interp(t[:, 0], pos, stops[:, c]) for c in range(3)], -1)[:, None, :].repeat(W, 1)

    # sun glow, low over the ridges
    sx, sy = 0.62 * W, 0.6 * H
    gx, gy = np.meshgrid(np.arange(W), np.arange(H))
    d = np.hypot(gx - sx, (gy - sy) * 1.1) / H
    sky += (np.exp(-(d / 0.06) ** 2) * 1.0)[..., None] * np.array([255, 215, 170])
    sky += (np.exp(-(d / 0.25) ** 2) * 0.35)[..., None] * np.array([255, 150, 140])

    # stars in the upper sky
    n = int(W * H / 2500)
    px, py = rng.integers(0, W, n), (rng.random(n) ** 2 * 0.5 * H).astype(int)
    b = rng.random(n) ** 3 * 200 * (1 - py / (0.5 * H))
    sky[py, px] += b[:, None]

    img = sky
    # ridges, far (hazy, light) to near (dark)
    layers = [(0.62, 0.05, [96, 58, 130]), (0.70, 0.06, [66, 38, 104]), (0.80, 0.07, [40, 22, 72]),
              (0.92, 0.06, [20, 12, 40])]
    for i, (base, amp, col) in enumerate(layers):
        top = ridge(xs, rng, base, amp) * H
        mask = (np.arange(H)[:, None] >= top[None, :]).astype(float)
        # a little light on the slopes facing the sun, fading downwards
        shade = np.clip(1.15 - (np.arange(H)[:, None] - top[None, :]) / (0.35 * H), 0.75, 1.15)
        layer = np.array(col, float)[None, None, :] * shade[..., None]
        img = img * (1 - mask[..., None]) + layer * mask[..., None]
        # haze above each ridge
        haze = np.exp(-np.clip(top[None, :] - np.arange(H)[:, None], 0, None) / (0.03 * H)) * (1 - mask) * (0.25 - i * 0.05)
        img = img * (1 - haze[..., None]) + np.array([200, 120, 160])[None, None, :] * haze[..., None]

    im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
    grain = rng.normal(0, 2.5, (H, W, 1))
    im = Image.fromarray(np.clip(np.asarray(im, float) + grain, 0, 255).astype(np.uint8))
    im.save(out, quality=92)
    print("wrote", out)


if __name__ == "__main__":
    main()
