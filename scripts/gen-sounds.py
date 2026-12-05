#!/usr/bin/env python3
"""Synthesise the shell's sound effects (assets/sounds/*.wav) from scratch: sine tones, bell partials
and filtered noise with envelopes — no recorded or third-party sample. Deterministic (fixed seed).
    python3 scripts/gen-sounds.py [out dir]      (default: assets/sounds next to this script)
"""
import math
import os
import random
import struct
import sys
import wave

RATE = 48000


def env(t, dur, attack=0.005, release=None):
    """Linear attack, exponential decay to silence at dur."""
    if t < attack:
        return t / attack
    k = (t - attack) / max(1e-6, dur - attack)
    return math.exp(-5.0 * k) * (1.0 - k) if release is None else max(0.0, 1.0 - k) ** release


def tone(freq, dur, amp=0.5, partials=((1, 1.0),), attack=0.005, release=None, glide=None):
    """A note: sum of partials (multiple, gain); glide = end frequency (linear)."""
    n = int(dur * RATE)
    out, ph = [], [0.0] * len(partials)
    for i in range(n):
        t = i / RATE
        f = freq if glide is None else freq + (glide - freq) * (t / dur)
        s = 0.0
        for j, (mul, g) in enumerate(partials):
            ph[j] += 2 * math.pi * f * mul / RATE
            s += g * math.sin(ph[j]) * math.exp(-t * mul * 1.5)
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


BELL = ((1, 1.0), (2.01, 0.35), (3.0, 0.12))
SOFT = ((1, 1.0), (2, 0.15))
# notes (Hz)
C5, E5, G5, A5, B5, C6, E6, G6 = 523.25, 659.25, 783.99, 880.0, 987.77, 1046.5, 1318.5, 1568.0

SOUNDS = {
    # a short dry tap
    "click": lambda: mix(0.05, (0, tone(2400, 0.035, partials=((1, 1.0),), attack=0.001)),
                         (0, noise(0.02, 0.5, 3000, 6000, seed=2))),
    # a soft wooden blip
    "tick": lambda: mix(0.12, (0, tone(1500, 0.08, partials=SOFT, attack=0.002))),
    # on: two notes up
    "toggle": lambda: mix(0.25, (0, tone(E6, 0.09, partials=SOFT, attack=0.002)),
                          (0.07, tone(G6, 0.14, partials=SOFT, attack=0.002))),
    # a quick slide down
    "switch": lambda: mix(0.15, (0, tone(A5 * 2, 0.12, partials=SOFT, attack=0.002, glide=E6))),
    # rising arpeggio
    "connect": lambda: mix(0.8, (0, tone(C6, 0.35, 0.45, BELL)), (0.09, tone(E6, 0.35, 0.45, BELL)),
                           (0.18, tone(G6, 0.55, 0.5, BELL))),
    # falling arpeggio, lower
    "disconnect": lambda: mix(0.9, (0, tone(G5, 0.35, 0.45, BELL)), (0.11, tone(E5, 0.35, 0.45, BELL)),
                              (0.22, tone(C5, 0.65, 0.5, BELL))),
    # two-note chime
    "notification": lambda: mix(1.2, (0, tone(E6, 0.6, 0.5, BELL)), (0.15, tone(B5, 0.9, 0.5, BELL))),
    # a swelling chord over a rising sweep
    "power_on": lambda: mix(1.8, (0, noise(1.2, 0.25, 300, 3000, seed=3, shape=lambda x: math.sin(math.pi * x) ** 2)),
                            (0.35, tone(C5, 1.4, 0.35, BELL, attack=0.25, release=2)),
                            (0.45, tone(G5, 1.3, 0.3, BELL, attack=0.25, release=2)),
                            (0.55, tone(E6, 1.2, 0.25, BELL, attack=0.25, release=2))),
    # the chord falling away
    "power_off": lambda: mix(1.9, (0, tone(E6, 1.0, 0.3, BELL, glide=C6)), (0.1, tone(G5, 1.2, 0.3, BELL, glide=E5)),
                             (0.2, tone(C5, 1.6, 0.35, BELL, glide=C5 * 0.75)),
                             (0.1, noise(1.4, 0.2, 2500, 250, seed=4, shape=lambda x: (1 - x) ** 2))),
    # air: noise swelling and opening up
    "swoosh": lambda: mix(0.8, (0, noise(0.75, 0.6, 400, 5000, seed=5, shape=lambda x: math.sin(math.pi * x) ** 1.5))),
}


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "sounds")
    os.makedirs(out, exist_ok=True)
    for name, make in SOUNDS.items():
        write(os.path.join(out, name + ".wav"), make())
    print("wrote", len(SOUNDS), "sounds to", os.path.normpath(out))


if __name__ == "__main__":
    main()
