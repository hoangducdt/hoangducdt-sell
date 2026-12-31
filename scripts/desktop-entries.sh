#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
dir="$data/applications"
theme="$data/icons/hicolor"
icons="$theme/scalable/apps"
run="${XDG_CONFIG_HOME:-$HOME/.config}/quickshell/hoangducdt/scripts/app.sh"
mark="X-Sell-App=true"
icon_mark='id="sell-app"'
own_entry() { grep -qx "$mark" "$1"; }
own_icon() { grep -qF "$icon_mark" "$1"; }
if [ "${1:-}" = --remove ]; then
    for f in "$dir"/dev.hoangducdt.sell.*.desktop; do
        [ -f "$f" ] && own_entry "$f" && rm -f -- "$f"
    done
    for f in "$icons"/dev.hoangducdt.sell.*.svg; do
        [ -f "$f" ] && own_icon "$f" && rm -f -- "$f"
    done
    exit 0
fi
if [[ "$run" =~ [[:cntrl:]] ]]; then
    exit 1
fi
mkdir -p "$dir" "$icons"
for src in "$repo"/assets/apps/icons/*.svg; do
    out="$icons/$(basename "$src")"
    [ ! -e "$out" ] || own_icon "$out" || continue
    tmp="$(mktemp "$icons/.sell-XXXXXX")"
    cat "$src" > "$tmp"
    chmod 644 "$tmp"
    mv -f -- "$tmp" "$out"
done
touch "$theme"
if [[ "$run" =~ ^[A-Za-z0-9/._+@-]+$ ]]; then
    command="$run"
else
    command="\"$(printf '%s' "$run" | sed -e 's/[\\"`$]/\\&/g' -e 's/\\/\\\\/g' -e 's/%/%%/g')\""
fi
for src in "$repo"/assets/apps/*.desktop; do
    out="$dir/$(basename "$src")"
    [ ! -e "$out" ] || own_entry "$out" || continue
    tmp="$(mktemp "$dir/.sell-XXXXXX")"
    RUN="$command" awk '{ i = index($0, "@APP@"); if (i) $0 = substr($0, 1, i - 1) ENVIRON["RUN"] substr($0, i + 5); print }' "$src" > "$tmp"
    chmod 644 "$tmp"
    mv -f -- "$tmp" "$out"
done
