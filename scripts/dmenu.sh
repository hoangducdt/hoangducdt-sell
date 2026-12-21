#!/bin/sh
prompt=""
while [ $# -gt 0 ]; do
    case "$1" in
        -p) prompt="${2:-}"; shift 2 ;;
        -i|-b|-f) shift ;;
        -l|-fn|-nb|-nf|-sb|-sf|-m|-w) shift 2 ;;
        *) shift ;;
    esac
done
run="${XDG_RUNTIME_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt/run}"
[ -d "$run" ] || { mkdir -p "${run%/*}" && mkdir -m 700 "$run"; } || exit 1
dir="$(mktemp -d "$run/sell-dmenu.XXXXXXXX")" || exit 1
trap 'rm -rf "$dir"' EXIT HUP INT TERM
cat > "$dir/in"
mkfifo "$dir/out" || exit 1
# shellcheck disable=SC2086
qs ${SELL_QS:--c hoangducdt} ipc call launcher dmenu "$dir" "$prompt" > /dev/null 2>&1 || exit 1
choice="$(timeout "${SELL_DMENU_TIMEOUT:-600}" sh -c 'IFS= read -r c < "$1/out" && printf "%s" "$c"' sh "$dir")" || exit 1
[ -n "$choice" ] || exit 1
printf '%s\n' "$choice"
