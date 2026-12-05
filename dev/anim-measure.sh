#!/usr/bin/env bash
# Measure how smoothly a panel opens: grab a screen region back to back with grim while the panel
# animates, then count the frames in which the panel visibly moved and the gaps between them.
#   dev/anim-measure.sh <panel> [runs] [region]     e.g. dev/anim-measure.sh dashboard 5 "1280,0 1280x700"
# panel: a name for `qs ipc call shell toggle` (dashboard, quickactions…). Needs grim + python3-pillow.
# Prints per run: moving frames, the median / max gap between them (ms), the animation's length.
# A/B the render loop: run it, change `//@ pragma Env QSG_RENDER_LOOP=` in shell.qml, restart qs, rerun.
# grim's own capture (~14 ms for 1280x700) bounds the resolution: a gap of 1 capture = as smooth as seen.
set -euo pipefail
panel=${1:?panel}; runs=${2:-5}; region=${3:-"1280,0 1280x700"}
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
qsipc() { qs -c "${QS_CONFIG:-hoangducdt}" ipc call shell "$@" >/dev/null; }
for r in $(seq 1 "$runs"); do
    mkdir -p "$dir/$r"; : > "$dir/$r/t"
    t0=$(date +%s%N)
    (sleep 0.05; qsipc toggle "$panel") &
    for i in $(seq -w 1 45); do
        grim -g "$region" -t ppm "$dir/$r/$i.ppm"
        echo "$(( ($(date +%s%N) - t0) / 1000000 ))" >> "$dir/$r/t"
    done
    wait
    qsipc toggle "$panel"; sleep 1
done
python3 -I - "$dir" "$runs" <<'EOF'
import sys, glob, statistics
from PIL import Image, ImageChops, ImageStat
d, runs = sys.argv[1], int(sys.argv[2])
for r in range(1, runs + 1):
    fs = sorted(glob.glob(f"{d}/{r}/*.ppm")); ts = [int(x) for x in open(f"{d}/{r}/t")]
    ims = [Image.open(f).convert("L") for f in fs]
    # a "moving" frame: differs from the one before by more than the background's noise (video, clock)
    diffs = [ImageStat.Stat(ImageChops.difference(a, b)).mean[0] for a, b in zip(ims, ims[1:])]
    noise = statistics.median(diffs)
    moves = [ts[i + 1] for i, x in enumerate(diffs) if x > max(1.0, noise * 4)]
    gaps = [b - a for a, b in zip(moves, moves[1:])]
    span = moves[-1] - moves[0] if moves else 0
    print(f"run {r}: moving frames {len(moves)}, gap median {statistics.median(gaps) if gaps else '-'} ms,"
          f" max {max(gaps) if gaps else '-'} ms, animation {span} ms, capture {round(ts[-1] / len(ts), 1)} ms")
EOF
