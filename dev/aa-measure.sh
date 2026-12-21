#!/usr/bin/env bash
set -euo pipefail
[ $# -ge 4 ] || { echo "usage: $0 X Y W H [FILE]" >&2; exit 2; }
f=${5:-}
if [ -z "$f" ]; then
    command -v grim >/dev/null || { echo "grim needed" >&2; exit 2; }
    f=$(mktemp --suffix=.png); trap 'rm -f "$f"' EXIT
    grim -g "$1,$2 $3x$4" "$f"; set -- 0 0 "$3" "$4"
fi
python3 -I - "$f" "$@" <<'PY'
import sys
from PIL import Image
x0, y0, w, h = map(int, sys.argv[2:6])
im = Image.open(sys.argv[1]).convert("L").crop((x0, y0, x0 + w, y0 + h)); px = im.load()
rows = mid = 0
for y in range(h):
    v = [px[x, y] for x in range(w)]
    for x in range(1, w - 3):
        a, b = v[x - 1], v[x + 2]
        if abs(b - a) >= 60:
            rows += 1
            lo, hi = min(a, b), max(a, b)
            if any(lo + 0.15 * (hi - lo) < v[k] < hi - 0.15 * (hi - lo) for k in (x, x + 1)): mid += 1
            break
print(f"rows with a step: {rows}, with an in-between pixel: {mid} ({100 * mid // max(1, rows)}%)")
PY
