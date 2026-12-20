#!/usr/bin/env python3
"""Press a lock key on a virtual uinput keyboard and read the keyboard LEDs after each press (5.97).

    sudo python3 -I dev/lock-key.py numlock|capslock|scrolllock [presses=2] [pause=1.5]

The compositor takes the key as from any keyboard: its lock state changes and it writes every keyboard's
LED. Needs root (/dev/uinput). On the machine in use only with its user's leave — the key goes to the
real session (AGENTS.md); an even number of presses leaves the lock as it was.
"""
import glob
import sys
import time

from evdev import UInput, ecodes

KEYS = {"numlock": ecodes.KEY_NUMLOCK, "capslock": ecodes.KEY_CAPSLOCK, "scrolllock": ecodes.KEY_SCROLLLOCK}


def leds(name):
    out = []
    for p in sorted(glob.glob(f"/sys/class/leds/input*::{name}")):
        with open(p + "/brightness") as f:
            out.append(f"{p.rsplit('/', 1)[-1].split('::')[0]}={f.read().strip()}")
    return " ".join(out)


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in KEYS:
        print(__doc__.strip().splitlines()[2].strip(), file=sys.stderr)
        return 2
    name, key = sys.argv[1], KEYS[sys.argv[1]]
    presses = int(sys.argv[2]) if len(sys.argv) > 2 else 2
    pause = float(sys.argv[3]) if len(sys.argv) > 3 else 1.5
    with UInput({ecodes.EV_KEY: [key]}, name="hoangducdt lock-key") as ui:
        time.sleep(1.5)  # (the compositor opens the new device)
        print(f"before   {leds(name)}", flush=True)
        for i in range(1, presses + 1):
            ui.write(ecodes.EV_KEY, key, 1)
            ui.syn()
            ui.write(ecodes.EV_KEY, key, 0)
            ui.syn()
            time.sleep(pause)
            print(f"press {i}  {leds(name)}", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
