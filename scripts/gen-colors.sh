#!/usr/bin/env bash
# gen-colors.sh <wallpaper> <scheme> <out.json> [source index 0-4]
# Generates both dark and light M3 palettes from an image/video with matugen and writes
# {"dark": {...}, "light": {...}} to <out.json>. On failure exits non-zero and leaves <out.json> untouched.
set -euo pipefail
src="$1"; scheme="${2:-scheme-tonal-spot}"; out="$3"; idx="${4:-0}"
# matugen's source colour: 0 = the wallpaper's most dominant … 4 (Settings → Appearance)
[[ "$idx" =~ ^[0-4]$ ]] || idx=0
repo="$(cd "$(dirname "$0")/.." && pwd)"
command -v matugen >/dev/null || { echo "matugen not installed" >&2; exit 2; }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

img="$src"
case "${src,,}" in
  *.mp4|*.webm|*.mkv|*.mov)
    img="$tmp/frame.jpg"
    ffmpegthumbnailer -i "$src" -o "$img" -s 512 -t 10% >/dev/null 2>&1 || ffmpeg -loglevel error -y -ss 1 -i "$src" -frames:v 1 "$img"
    ;;
esac

for mode in dark light; do
  cat > "$tmp/$mode.toml" <<CFG
[config]

[templates.sell]
input_path = "$repo/templates/sell-colors.json"
output_path = "$tmp/$mode.json"
CFG
  # an image with fewer colours than <idx>: its most dominant one
  matugen image "$img" -m "$mode" -t "$scheme" -c "$tmp/$mode.toml" --source-color-index "$idx" -q 2>/dev/null \
    || { [ "$idx" != 0 ] && idx=0 && matugen image "$img" -m "$mode" -t "$scheme" -c "$tmp/$mode.toml" --source-color-index 0 -q; }
done

printf '{"source": %s, "index": %s, "dark": %s, "light": %s}\n' \
  "$(printf '%s' "$src" | python3 -c 'import json,sys;print(json.dumps(sys.stdin.read()))')" "$idx" \
  "$(cat "$tmp/dark.json")" "$(cat "$tmp/light.json")" > "$tmp/out.json"
python3 -c 'import json,sys;json.load(open(sys.argv[1]))' "$tmp/out.json"
# Atomic replace: temp file on the same filesystem as <out>, then rename.
mkdir -p "$(dirname "$out")"
final="$(mktemp "$(dirname "$out")/.colors.XXXXXX")"
cp "$tmp/out.json" "$final" && mv -f "$final" "$out" || { rm -f "$final"; exit 1; }
