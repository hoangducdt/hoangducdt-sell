#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
app="${1:-}"
[[ "$app" =~ ^[a-z]+$ ]] && [ -f "$repo/app-$app.qml" ] || { echo "app.sh: view|files|edit|play|pdf|get|disks [FILE|URL…]" >&2; exit 2; }
shift
n=0
for a in "$@"; do
    case "$a" in
        file://*) a="${a#file://}"; a="/${a#*/}"; a="${a//\\/\\\\}"; printf -v a '%b' "${a//%/\\x}" ;;
        /*) ;;
        ftp://*|ftps://*) case "$app" in get|play) ;; *) a="$PWD/$a" ;; esac ;;
        http://*|https://*) [ "$app" = get ] || [ "$app" = play ] || a="$PWD/$a" ;;
        magnet:*) [ "$app" = get ] || a="$PWD/$a" ;;
        ed2k://*) [ "$app" = get ] || a="$PWD/$a" ;;
        rtsp://*|rtsps://*|rtmp://*|rtmps://*|mms://*|mmsh://*|srt://*|rtp://*|udp://*|smb://*|sftp://*|dvd://*|bd://*|cdda://*) [ "$app" = play ] || a="$PWD/$a" ;;
        *) a="$PWD/$a" ;;
    esac
    export "SELL_APP_ARG$n=$a"
    n=$((n + 1))
done
export SELL_APP_ARGC="$n"
if [ "$app" = edit ]; then
    call() { timeout 5 qs ipc -p "$repo/app-edit.qml" call editor "$@" 2>/dev/null; }
    if [ "$(call raise)" = ok ]; then
        for ((i = 0; i < n; i++)); do v="SELL_APP_ARG$i"; [ "$(call openFile "${!v}")" = ok ] || break; done
        [ "$i" -lt "$n" ] || exit 0
    fi
fi
if [ "$app" = get ]; then
    call() { timeout 5 qs ipc -p "$repo/app-get.qml" call downloads "$@" 2>/dev/null; }
    if [ "$(call raise)" = ok ]; then
        for ((i = 0; i < n; i++)); do v="SELL_APP_ARG$i"; call add "${!v}" >/dev/null; done
        exit 0
    fi
fi
if [ "$app" = play ] && [ "$n" -gt 0 ]; then
    call() { timeout 5 qs ipc --pid "$pid" call player "$@" 2>/dev/null; }
    for pid in $(timeout 5 qs list -j -p "$repo/app-play.qml" 2>/dev/null | sed -n 's/^ *"pid": *\([0-9][0-9]*\),*$/\1/p'); do
        [ "$(call take "$SELL_APP_ARG0")" = ok ] || continue
        for ((i = 1; i < n; i++)); do v="SELL_APP_ARG$i"; [ "$(call add "${!v}")" = ok ] || break; done
        [ "$i" -lt "$n" ] || exit 0
        left=0
        for ((; i < n; i++)); do v="SELL_APP_ARG$i"; export "SELL_APP_ARG$left=${!v}"; left=$((left + 1)); done
        export SELL_APP_ARGC="$left"
        break
    done
fi
exec "$repo/scripts/run.sh" -p "$repo/app-$app.qml"
