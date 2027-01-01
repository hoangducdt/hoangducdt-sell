#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
app="${1:-}"
[[ "$app" =~ ^[a-z]+$ ]] && [ -f "$repo/app-$app.qml" ] || { echo "app.sh: view|files|edit|play|pdf|get|disks|share [FILE|URL…]" >&2; exit 2; }
shift
n=0
for a in "$@"; do
    case "$a" in
        file://*) a="${a#file://}"; a="/${a#*/}"; a="${a//\\/\\\\}"; printf -v a '%b' "${a//%/\\x}" ;;
        /*) ;;
        trash:*) [ "$app" = files ] && a="trash:///" || a="$PWD/$a" ;;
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
other=""
claim() {
    local f="${XDG_RUNTIME_DIR:-}/sell-$app.pid" pid
    [ -n "${XDG_RUNTIME_DIR:-}" ] && [ -w "$XDG_RUNTIME_DIR" ] || return 0
    exec 9>> "$f"
    flock -w 5 9 || { exec 9>&-; return 0; }
    pid="$(cat "$f")"
    if [[ "$pid" =~ ^[0-9]+$ ]] && alive "$pid"; then other="$pid"; exec 9>&-; return 1; fi
    printf '%s' "$$" > "$f"
    exec 9>&-
}
alive() {
    local line
    [ "$1" != "$$" ] && line="$({ tr '\0' ' ' < "/proc/$1/cmdline"; } 2>/dev/null)" || return 1
    [[ "$line" =~ app(\.sh\ $app|-$app\.qml)(\ |$) ]]
}
if [ "$app" = edit ] || [ "$app" = get ]; then
    given=0
    call() { timeout 5 qs ipc -p "$repo/app-$app.qml" call "$@" 2>/dev/null; }
    hand() {
        if [ "$app" = edit ]; then
            [ "$(call editor raise)" = ok ] || return 1
            for ((; given < n; given++)); do v="SELL_APP_ARG$given"; [ "$(call editor openFile "${!v}")" = ok ] || return 1; done
        else
            [ "$(call downloads raise)" = ok ] || return 1
            for ((; given < n; given++)); do v="SELL_APP_ARG$given"; case "$(call downloads add "${!v}")" in ok|no) ;; *) return 1 ;; esac; done
        fi
    }
    stuck() {
        . "$repo/scripts/i18n.sh"
        notify-send -a "Hoàng Đức Sell" -i "dev.hoangducdt.sell.$app" -- "$(t "Cửa sổ đang mở không trả lời")" "$(t "Đóng cửa sổ đó rồi mở lại tệp hoặc liên kết")" || true
        exit 1
    }
    hand && exit 0
    until claim; do
        late=$((SECONDS + ${SELL_APP_WAIT:-30}))
        while alive "$other"; do
            hand && exit 0
            [ "$SECONDS" -lt "$late" ] || { alive "$other" && stuck; break; }
            sleep 0.25
        done
    done
    left=0
    for ((i = given; i < n; i++)); do v="SELL_APP_ARG$i"; export "SELL_APP_ARG$left=${!v}"; left=$((left + 1)); done
    export SELL_APP_ARGC="$left"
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
