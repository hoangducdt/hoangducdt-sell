#!/usr/bin/env python3
"""Synthesise the shell's sound effects (assets/sounds/<pack>/*.wav) from scratch: tones, bell partials
and filtered noise with envelopes — no recorded or third-party sample. Deterministic (fixed seeds).
Each pack plays the same little motifs with its own timbre (lib/sounds.js lists packs and events).
    python3 scripts/gen-sounds.py [out dir]      (default: assets/sounds next to this script)
"""
import math
import os
import random
import struct
import sys
import wave

RATE = 32000     # UI blips: plenty, and a third smaller than 48 kHz


def env(t, dur, attack=0.005, release=None):
    """Linear attack, exponential decay to silence at dur."""
    if t < attack:
        return t / attack
    k = (t - attack) / max(1e-6, dur - attack)
    return math.exp(-5.0 * k) * (1.0 - k) if release is None else max(0.0, 1.0 - k) ** release


def osc(ph, shape):
    if shape == "square":   # band-limited: odd harmonics up to the 7th (soft 8-bit)
        return sum(math.sin(ph * h) / h for h in (1, 3, 5, 7)) * 0.9
    return math.sin(ph)


def tone(freq, dur, amp=0.5, partials=((1, 1.0),), attack=0.005, release=None, glide=None, shape="sine", damp=1.5):
    """A note: sum of partials (multiple, gain); glide = start frequency ratio (slides to freq fast)."""
    n = int(dur * RATE)
    out, ph = [], [0.0] * len(partials)
    for i in range(n):
        t = i / RATE
        f = freq if glide is None else freq * (1 + (glide - 1) * math.exp(-t / 0.03))
        s = 0.0
        for j, (mul, g) in enumerate(partials):
            ph[j] += 2 * math.pi * f * mul / RATE
            s += g * osc(ph[j], shape) * math.exp(-t * mul * damp)
        out.append(amp * s * env(t, dur, attack, release))
    return out


def noise(dur, amp=0.4, cutoff0=800.0, cutoff1=4000.0, seed=1, shape=None):
    """Low-passed white noise, the cutoff sweeping cutoff0 → cutoff1; shape(t/dur) = envelope."""
    rnd = random.Random(seed)
    n = int(dur * RATE)
    out, y = [], 0.0
    for i in range(n):
        x = i / n
        fc = cutoff0 + (cutoff1 - cutoff0) * x
        a = 1 - math.exp(-2 * math.pi * fc / RATE)
        y += a * (rnd.uniform(-1, 1) - y)
        out.append(amp * y * (shape(x) if shape else env(i / RATE, dur)))
    return out


def mix(length, *parts):
    """parts: (offset s, samples)."""
    buf = [0.0] * int(length * RATE)
    for off, s in parts:
        o = int(off * RATE)
        for i, v in enumerate(s):
            if o + i < len(buf):
                buf[o + i] += v
    return buf


def write(path, samples, peak=0.7):
    m = max(1e-9, max(abs(v) for v in samples))
    g = peak / m
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1, min(1, v * g)) * 32767)) for v in samples))


# notes (Hz)
C5, E5, G5, A5, B5, C6, E6, G6 = 523.25, 659.25, 783.99, 880.0, 987.77, 1046.5, 1318.5, 1568.0

# timbres: chime = ringing notes, tap = short ones; oct = pitch factor, len = duration factor
PACKS = {
    "soft": dict(chime=((1, 1.0), (2.01, 0.35), (3.0, 0.12)), tap=((1, 1.0), (2, 0.15)), oct=1.0, len=1.0),
    "glass": dict(chime=((1, 1.0), (2.76, 0.5), (5.4, 0.25), (8.93, 0.1)), tap=((1, 1.0), (2.76, 0.3)),
                  oct=2.0, len=1.4, damp=0.6),
    "wood": dict(chime=((1, 1.0), (3.93, 0.45), (9.4, 0.12)), tap=((1, 1.0), (3.93, 0.3)), oct=0.5, len=0.6, damp=4.0),
    "retro": dict(chime=((1, 1.0),), tap=((1, 1.0),), oct=1.0, len=0.8, shape="square", release=1),
    "bubble": dict(chime=((1, 1.0), (2, 0.1)), tap=((1, 1.0),), oct=1.0, len=0.9, glide=0.55),
}


def pack_sounds(name, p):
    def note(f, dur, amp=0.5, kind="chime", **kw):
        o = dict(partials=p[kind], shape=p.get("shape", "sine"), glide=p.get("glide"), damp=p.get("damp", 1.5),
                 release=p.get("release"))
        o.update(kw)
        return tone(f * p["oct"], dur * p["len"], amp, **o)
    L = p["len"]
    retro = name == "retro"
    return {
        # a short dry tap
        "click": lambda: mix(0.06 * L, (0, note(2400, 0.035, kind="tap", attack=0.001)),
                             *([] if retro else [(0, noise(0.02, 0.5, 3000, 6000, seed=2))])),
        # a soft blip
        "tick": lambda: mix(0.13 * L, (0, note(1500, 0.08, kind="tap", attack=0.002))),
        # on: two notes up
        "toggle": lambda: mix(0.26 * L, (0, note(E6, 0.09, kind="tap", attack=0.002)),
                              (0.07 * L, note(G6, 0.14, kind="tap", attack=0.002))),
        # a quick slide down
        "switch": lambda: mix(0.16 * L, (0, note(A5 * 2, 0.12, kind="tap", attack=0.002, glide=E6 / (A5 * 2)))),
        # rising arpeggio
        "connect": lambda: mix(0.85 * L, (0, note(C6, 0.35, 0.45)), (0.09 * L, note(E6, 0.35, 0.45)),
                               (0.18 * L, note(G6, 0.55))),
        # falling arpeggio, lower
        "disconnect": lambda: mix(0.95 * L, (0, note(G5, 0.35, 0.45)), (0.11 * L, note(E5, 0.35, 0.45)),
                                  (0.22 * L, note(C5, 0.65))),
        # two-note chime
        "notification": lambda: mix(1.25 * L, (0, note(E6, 0.6)), (0.15 * L, note(B5, 0.9))),
        # a swelling chord over a rising sweep
        "power_on": lambda: mix(1.85 * L, (0, noise(1.2 * L, 0.25, 300, 3000, seed=3, shape=lambda x: math.sin(math.pi * x) ** 2)),
                                (0.35 * L, note(C5, 1.4, 0.35, attack=0.25, release=2)),
                                (0.45 * L, note(G5, 1.3, 0.3, attack=0.25, release=2)),
                                (0.55 * L, note(E6, 1.2, 0.25, attack=0.25, release=2))),
        # the chord falling away
        "power_off": lambda: mix(1.95 * L, (0, note(E6, 1.0, 0.3, glide=None)), (0.1 * L, note(G5, 1.2, 0.3, glide=None)),
                                 (0.2 * L, note(C5, 1.6, 0.35, glide=None)),
                                 (0.1 * L, noise(1.4 * L, 0.2, 2500, 250, seed=4, shape=lambda x: (1 - x) ** 2))),
        # a panel opening / closing: each pack its own (soft: air swelling and opening up)
        "swoosh": SWOOSH[name](note),
    }


def _air(dur, amp, c0, c1, seed, power=1.5):
    return noise(dur, amp, c0, c1, seed=seed, shape=lambda x: math.sin(math.pi * x) ** power)


SWOOSH = {
    "soft": lambda note: lambda: mix(0.8, (0, _air(0.75, 0.6, 400, 5000, 5))),
    # brighter air with a glassy shimmer sliding up
    "glass": lambda note: lambda: mix(0.9, (0, _air(0.6, 0.35, 1500, 9000, 6, 2)),
                                      (0.12, note(E6, 0.55, 0.3, kind="tap", glide=0.6))),
    # low, short air ending on a soft knock
    "wood": lambda note: lambda: mix(0.6, (0, _air(0.4, 0.22, 200, 1800, 7, 1.2)),
                                     (0.3, note(E6, 0.2, 0.45, kind="tap", attack=0.002))),
    # three bubbles rising
    "bubble": lambda note: lambda: mix(0.7, (0, note(C5, 0.16, 0.45, kind="tap")), (0.12, note(E5, 0.16, 0.45, kind="tap")),
                                       (0.24, note(A5, 0.22, 0.5, kind="tap")), (0, _air(0.5, 0.03, 300, 1500, 8))),
    # 8-bit: a pitch sweep
    "retro": lambda note: lambda: mix(0.8, (0, note(300, 0.6, 0.4, kind="tap", glide=0.4, release=1))),
}


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "sounds")
    n = 0
    for name, p in PACKS.items():
        d = os.path.join(out, name)
        os.makedirs(d, exist_ok=True)
        for ev, make in pack_sounds(name, p).items():
            write(os.path.join(d, ev + ".wav"), make())
            n += 1
    print("wrote", n, "sounds to", os.path.normpath(out))


if __name__ == "__main__":
    main()
