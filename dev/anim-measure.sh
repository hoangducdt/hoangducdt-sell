#!/usr/bin/env bash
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
    diffs = [ImageStat.Stat(ImageChops.difference(a, b)).mean[0] for a, b in zip(ims, ims[1:])]
    noise = statistics.median(diffs)
    moves = [ts[i + 1] for i, x in enumerate(diffs) if x > max(1.0, noise * 4)]
    gaps = [b - a for a, b in zip(moves, moves[1:])]
    span = moves[-1] - moves[0] if moves else 0
    print(f"run {r}: moving frames {len(moves)}, gap median {statistics.median(gaps) if gaps else '-'} ms,"
          f" max {max(gaps) if gaps else '-'} ms, animation {span} ms, capture {round(ts[-1] / len(ts), 1)} ms")
EOF
