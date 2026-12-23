#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=scripts/lib.sh
. "$(dirname "$0")/lib.sh"
src="$1"; scheme="${2:-scheme-tonal-spot}"; out="$3"; idx="${4:-0}"
[[ "$idx" =~ ^[0-4]$ ]] || idx=0
repo="$(cd "$(dirname "$0")/.." && pwd)"
command -v matugen >/dev/null || { echo "matugen not installed" >&2; exit 2; }
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT

img="$src"
case "${src,,}" in
  *.mp4|*.webm|*.mkv|*.mov)
    img="$tmp/frame.jpg"
    sell_frame_of "$src" "$img" 512
    ;;
esac

for mode in dark light; do
  cat > "$tmp/$mode.toml" <<CFG
[config]

[templates.sell]
input_path = "$repo/templates/sell-colors.json"
output_path = "$tmp/$mode.json"
CFG
  matugen image "$img" -m "$mode" -t "$scheme" -c "$tmp/$mode.toml" --source-color-index "$idx" -q 2>/dev/null \
    || { [ "$idx" != 0 ] && idx=0 && matugen image "$img" -m "$mode" -t "$scheme" -c "$tmp/$mode.toml" --source-color-index 0 -q; }
done

printf '{"source": %s, "index": %s, "dark": %s, "light": %s}\n' \
  "$(printf '%s' "$src" | python3 -I -c 'import json,sys;print(json.dumps(sys.stdin.read()))')" "$idx" \
  "$(cat "$tmp/dark.json")" "$(cat "$tmp/light.json")" > "$tmp/out.json"
python3 -I -c 'import json,sys;json.load(open(sys.argv[1]))' "$tmp/out.json"
sell_atomic_put "$tmp/out.json" "$out" || exit 1
