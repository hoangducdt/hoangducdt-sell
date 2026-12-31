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
service="$data/dbus-1/services/org.freedesktop.FileManager1.service"
own_service() { grep -q '/scripts/show-files\.sh"\{0,1\}$' "$1"; }
reload_bus() { [ -z "${DBUS_SESSION_BUS_ADDRESS:-}" ] || timeout 5 busctl --user call org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus ReloadConfig >/dev/null 2>&1 || true; }
own_icon() { grep -qF "$icon_mark" "$1"; }
if [ "${1:-}" = --remove ]; then
    for f in "$dir"/dev.hoangducdt.sell.*.desktop; do
        [ -f "$f" ] && own_entry "$f" && rm -f -- "$f"
    done
    for f in "$icons"/dev.hoangducdt.sell.*.svg; do
        [ -f "$f" ] && own_icon "$f" && rm -f -- "$f"
    done
    if [ -f "$service" ] && own_service "$service"; then rm -f -- "$service"; reload_bus; fi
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
if [ ! -e "$service" ] || own_service "$service"; then
    show="${run%/app.sh}/show-files.sh"
    [[ "$show" =~ ^[A-Za-z0-9/._+@-]+$ ]] || show="\"$(printf '%s' "$show" | sed 's/[\\"`$]/\\&/g')\""
    text="$(printf '[D-BUS Service]\nName=org.freedesktop.FileManager1\nExec=%s' "$show")"
    if [ "$text" != "$(cat "$service" 2>/dev/null)" ]; then
        mkdir -p "${service%/*}"
        tmp="$(mktemp "${service%/*}/.sell-XXXXXX")"
        printf '%s\n' "$text" > "$tmp"
        chmod 644 "$tmp"
        mv -f -- "$tmp" "$service"
        reload_bus
    fi
fi
