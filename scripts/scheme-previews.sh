#!/usr/bin/env bash
# scheme-previews.sh <wallpaper> <out.json>
# The colours every matugen scheme would give this wallpaper (Settings → Appearance: one tile per
# scheme). Writes {"source": <wallpaper>, "schemes": {<scheme>: {dark: {...}, light: {...}}}}.
# Cached: nothing is done while <out.json> is for the same source and newer than it.
set -euo pipefail
src=${1:?wallpaper}; out=${2:?out}
[ -f "$src" ] || { echo "scheme-previews: not found: $src" >&2; exit 1; }
command -v matugen >/dev/null || { echo "matugen not installed" >&2; exit 2; }
if [ -s "$out" ] && ! [ "$src" -nt "$out" ] && python3 -c 'import json,sys; sys.exit(json.load(open(sys.argv[1])).get("source") != sys.argv[2])' "$out" "$src" 2>/dev/null; then
    exit 0
fi
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
img="$src"
case "${src,,}" in
  *.mp4|*.webm|*.mkv|*.mov)
    img="$tmp/frame.jpg"
    ffmpegthumbnailer -i "$src" -o "$img" -s 512 -t 10% >/dev/null 2>&1 || ffmpeg -loglevel error -y -ss 1 -i "$src" -frames:v 1 "$img"
    ;;
esac
schemes="scheme-tonal-spot scheme-vibrant scheme-expressive scheme-content scheme-fidelity scheme-fruit-salad scheme-rainbow scheme-neutral scheme-monochrome"
pids=()
for s in $schemes; do
    matugen image "$img" -m dark -t "$s" --json hex --dry-run --source-color-index 0 -q > "$tmp/$s.json" &
    pids+=($!)
done
for p in "${pids[@]}"; do wait "$p" || { echo "scheme-previews: matugen failed" >&2; exit 1; }; done
python3 - "$src" "$tmp" "$tmp/out.json" $schemes <<'PY'
import json, sys
src, d, out, names = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
keys = {"primary": "primary", "secondary": "secondary", "tertiary": "tertiary", "surface": "surface",
        "surfaceContainer": "surface_container", "surfaceContainerHighest": "surface_container_highest",
        "primaryContainer": "primary_container", "onSurface": "on_surface", "onPrimary": "on_primary"}
res = {}
for n in names:
    c = json.load(open(f"{d}/{n}.json"))["colors"]
    res[n] = {m: {k: c[v][m]["color"].lower() for k, v in keys.items() if v in c} for m in ("dark", "light")}
json.dump({"source": src, "schemes": res}, open(out, "w"))
PY
mkdir -p "$(dirname "$out")"
final=$(mktemp "$(dirname "$out")/.sp.XXXXXX")
cp "$tmp/out.json" "$final" && mv -f "$final" "$out" || { rm -f "$final"; exit 1; }
