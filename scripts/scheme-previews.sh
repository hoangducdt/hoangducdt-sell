#!/usr/bin/env bash
# scheme-previews.sh <wallpaper> <out.json> [source index 0-4]
# The colours every matugen scheme would give this wallpaper from its source colour <index>
# (Settings → Appearance: one tile per scheme), and the wallpaper's source colours (one swatch each).
# Writes {"source": <wallpaper>, "index": n, "sources": ["#rrggbb"…], "schemes": {<scheme>: {dark, light}}}.
# Cached: nothing is done while <out.json> is for the same source and index and newer than it.
set -euo pipefail
src=${1:?wallpaper}; out=${2:?out}; idx=${3:-0}
[[ "$idx" =~ ^[0-4]$ ]] || idx=0
[ -f "$src" ] || { echo "scheme-previews: not found: $src" >&2; exit 1; }
command -v matugen >/dev/null || { echo "matugen not installed" >&2; exit 2; }
if [ -s "$out" ] && ! [ "$src" -nt "$out" ] && python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); sys.exit(d.get("source") != sys.argv[2] or d.get("index", 0) != int(sys.argv[3]) or "sources" not in d)' "$out" "$src" "$idx" 2>/dev/null; then
    exit 0
fi
pids=()
# (one matugen failing stops the others too — audit 4 R1#L7)
tmp=$(mktemp -d); trap 'kill "${pids[@]}" 2>/dev/null || true; rm -rf "$tmp"' EXIT
img="$src"
case "${src,,}" in
  *.mp4|*.webm|*.mkv|*.mov)
    img="$tmp/frame.jpg"
    ffmpegthumbnailer -i "$src" -o "$img" -s 512 -t 10% >/dev/null 2>&1 || ffmpeg -loglevel error -y -ss 1 -i "$src" -frames:v 1 "$img"
    ;;
esac
schemes="scheme-tonal-spot scheme-vibrant scheme-expressive scheme-content scheme-fidelity scheme-fruit-salad scheme-rainbow scheme-neutral scheme-monochrome"
for s in $schemes; do
    matugen image "$img" -m dark -t "$s" --json hex --dry-run --source-color-index "$idx" -q > "$tmp/$s.json" &
    pids+=($!)
done
for p in "${pids[@]}"; do wait "$p" || { echo "scheme-previews: matugen failed" >&2; exit 1; }; done
matugen image "$img" --show-source-colors -q > "$tmp/sources.txt" 2>/dev/null || :
python3 - "$src" "$tmp" "$tmp/out.json" "$idx" $schemes <<'PY'
import json, re, sys
src, d, out, idx, names = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), sys.argv[5:]
sources = [l.strip().lower() for l in open(f"{d}/sources.txt") if re.fullmatch(r"#[0-9a-fA-F]{6}", l.strip())][:5]
keys = {"primary": "primary", "secondary": "secondary", "tertiary": "tertiary", "surface": "surface",
        "surfaceContainer": "surface_container", "surfaceContainerHighest": "surface_container_highest",
        "primaryContainer": "primary_container", "onSurface": "on_surface", "onPrimary": "on_primary"}
res = {}
for n in names:
    c = json.load(open(f"{d}/{n}.json"))["colors"]
    res[n] = {m: {k: c[v][m]["color"].lower() for k, v in keys.items() if v in c} for m in ("dark", "light")}
json.dump({"source": src, "index": idx, "sources": sources, "schemes": res}, open(out, "w"))
PY
mkdir -p "$(dirname "$out")"
final=$(mktemp "$(dirname "$out")/.sp.XXXXXX")
cp "$tmp/out.json" "$final" && mv -f "$final" "$out" || { rm -f "$final"; exit 1; }
