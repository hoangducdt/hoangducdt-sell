#!/usr/bin/env python3
"""Record the microphone for voice input (AI panel): voice-rec.py <out.wav>

- The source: PipeWire's default one, else the first real microphone (not a monitor) — a
  machine with a mic but no default source used to fail ("no target node available").
- Writes a 16 kHz mono 16-bit WAV and prints the input level ("L 0.000".."L 1.000", ~20 a second)
  so the panel can draw a live wave.
- SIGINT / SIGTERM: stop, finish the file, exit 0. Exit 3 (and "nomic" on stdout): no microphone.
"""
import array
import math
import signal
import subprocess
import sys
import wave

RATE, CHUNK = 16000, 800          # 50 ms


def sources():
    try:
        out = subprocess.run(["pactl", "list", "short", "sources"], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    return [line.split("\t")[1] for line in out.splitlines() if len(line.split("\t")) > 1]


def pick_source(names, default):
    """The default source when it exists, else the first one that isn't a monitor."""
    if default and default in names:
        return default
    real = [n for n in names if not n.endswith(".monitor")]
    # a USB / Bluetooth headset's mic before the board's analog input (often an empty line-in)
    real.sort(key=lambda n: 0 if (".usb-" in n or "bluez" in n) else 1)
    return real[0] if real else None


def level(samples):
    if not samples:
        return 0.0
    rms = math.sqrt(sum(s * s for s in samples) / len(samples)) / 32768.0
    # a speaking voice is ~0.02–0.3 RMS: spread it over 0..1 (log-ish)
    return max(0.0, min(1.0, (20 * math.log10(rms + 1e-6) + 60) / 50))


def main():
    if len(sys.argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    # stop asked at any moment (even before pw-record runs) ends cleanly
    stop = {"now": False}

    def on_signal(_sig, _frame):
        stop["now"] = True
    signal.signal(signal.SIGINT, on_signal)
    signal.signal(signal.SIGTERM, on_signal)
    try:
        default = subprocess.run(["pactl", "get-default-source"], capture_output=True, text=True, timeout=5).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        default = ""
    src = pick_source(sources(), default)
    if not src:
        print("nomic", flush=True)
        return 3
    # --raw: plain little-endian samples (to stdout pw-record otherwise wraps them in a big-endian
    # AU stream — read as s16le that is loud noise: a full-scale "wave" and a garbled recording)
    try:
        rec = subprocess.Popen(["pw-record", "--raw", "--target", src, "--rate", str(RATE), "--channels", "1", "--format", "s16", "-"],
                               stdout=subprocess.PIPE)
    except FileNotFoundError:
        print("nopwrecord", flush=True)
        return 4

    with wave.open(sys.argv[1], "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        while not stop["now"]:
            data = rec.stdout.read(CHUNK * 2)
            if not data:
                break
            w.writeframes(data)
            a = array.array("h")
            a.frombytes(data[: len(data) - len(data) % 2])
            print("L %.3f" % level(a), flush=True)
    rec.terminate()
    try:
        rec.wait(timeout=2)
    except subprocess.TimeoutExpired:
        rec.kill()
    # stopped by us: fine; pw-record dying on its own before anything was heard: an error
    return 0 if stop["now"] else (rec.returncode or 1)


if __name__ == "__main__":
    sys.exit(main())
