#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
name=io.github.hoangducdt.sell_get
config="${XDG_CONFIG_HOME:-$HOME/.config}"
state="${XDG_DATA_HOME:-$HOME/.local/share}/hoangducdt/get"
bin="${SELL_GET_BINDIR:-$HOME/.local/bin}/sell-get"
host="$state/browser-host"
chromium=(microsoft-edge BraveSoftware/Brave-Browser chromium google-chrome vivaldi)
gecko=("$HOME/.mozilla" "$config/mozilla")

here() {
    local c
    [ ! -d "$config/$1" ] || return 0
    case "$1" in
        microsoft-edge) set -- microsoft-edge-stable microsoft-edge ;;
        BraveSoftware/*) set -- brave brave-browser ;;
        chromium) set -- chromium ;;
        google-chrome) set -- google-chrome-stable google-chrome ;;
        vivaldi) set -- vivaldi-stable vivaldi ;;
    esac
    for c in "$@"; do ! command -v "$c" >/dev/null || return 0; done
    return 1
}

remove() {
    local d f
    for d in "${chromium[@]/#/$config/}"; do
        f="$d/NativeMessagingHosts/$name.json"
        [ ! -f "$f" ] || rm -f -- "$f"
        for f in "$d/External Extensions"/*.json; do
            [ ! -f "$f" ] || ! grep -qF "$state/extension.crx" "$f" || rm -f -- "$f"
        done
    done
    for d in "${gecko[@]}"; do
        f="$d/native-messaging-hosts/$name.json"
        [ ! -f "$f" ] || rm -f -- "$f"
    done
    rm -f -- "$host" "$state/extension.crx" "$state/extension.xpi"
}

place() {
    local tmp
    mkdir -p "$(dirname "$2")"
    tmp="$(mktemp "$(dirname "$2")/.sell-XXXXXX")"
    printf '%s\n' "$1" > "$tmp"
    chmod "$3" "$tmp"
    mv -f -- "$tmp" "$2"
}

case "${1:-}" in
    "") ;;
    --remove) remove; exit 0 ;;
    *) echo "usage: browser-link.sh [--remove]" >&2; exit 64 ;;
esac

place "#!/bin/sh
exec $(printf '%q' "$bin") browser" "$host" 755
[ -x "$bin" ] || exit 0
packed="$("$bin" pack "$repo/browser" "$state")"
id="${packed% *}" version="${packed#* }"

json() {
    python3 -I - "$@" <<'P'
import json, sys
kind, *a = sys.argv[1:]
if kind == "extension":
    print(json.dumps({"external_crx": a[0], "external_version": a[1]}, ensure_ascii=False))
else:
    name, host, who = a
    print(json.dumps({"name": name, "description": "Hoàng Đức Sell", "path": host, "type": "stdio", kind: [who]}, ensure_ascii=False))
P
}
for b in "${chromium[@]}"; do
    here "$b" || continue
    d="$config/$b"
    place "$(json allowed_origins "$name" "$host" "chrome-extension://$id/")" "$d/NativeMessagingHosts/$name.json" 644
    place "$(json extension "$state/extension.crx" "$version")" "$d/External Extensions/$id.json" 644
done
fox="$(json allowed_extensions "$name" "$host" sell-get@hoangducdt.github.io)"
linked=""
for d in "${gecko[@]}"; do
    [ -d "$d" ] || continue
    linked=1
    place "$fox" "$d/native-messaging-hosts/$name.json" 644
done
if [ -z "$linked" ] && command -v firefox >/dev/null; then place "$fox" "$HOME/.mozilla/native-messaging-hosts/$name.json" 644; fi
