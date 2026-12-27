#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
dir="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
run="${XDG_CONFIG_HOME:-$HOME/.config}/quickshell/hoangducdt/scripts/app.sh"
mark="X-Sell-App=true"
if [ "${1:-}" = --remove ]; then
    for f in "$dir"/dev.hoangducdt.sell.*.desktop; do
        [ -f "$f" ] && grep -qx "$mark" "$f" && rm -f -- "$f"
    done
    exit 0
fi
quoted="$(printf '%s' "$run" | sed -e 's/[\\"`$]/\\\\&/g' -e 's/%/%%/g')"
mkdir -p "$dir"
for src in "$repo"/assets/apps/*.desktop; do
    out="$dir/$(basename "$src")"
    [ ! -e "$out" ] || grep -qx "$mark" "$out" || continue
    tmp="$(mktemp "$dir/.sell-XXXXXX")"
    RUN="$quoted" awk '{ i = index($0, "@APP@"); if (i) $0 = substr($0, 1, i - 1) "\"" ENVIRON["RUN"] "\"" substr($0, i + 5); print }' "$src" > "$tmp"
    chmod 644 "$tmp"
    mv -f -- "$tmp" "$out"
done
