#!/usr/bin/env bash
set -u
uid=$(id -u)
home_trash="${SELL_TRASH_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/Trash}"
declare -A best best_date best_trash read_trash top_of
status=0

read_one() {
    local t=$1 top=$2 info line p d
    [ -d "$t/info" ] || return 0
    for info in "$t/info"/*.trashinfo; do
        [ -f "$info" ] || continue
        p="" d=""
        while IFS= read -r line || [ -n "$line" ]; do
            line=${line%$'\r'}
            case $line in
                Path=*) [ -n "$p" ] || p=${line#Path=} ;;
                DeletionDate=*) [ -n "$d" ] || d=${line#DeletionDate=} ;;
            esac
        done < "$info"
        [ -n "$p" ] || continue
        p=${p//\\/\\\\}
        printf -v p '%b' "${p//%/\\x}"
        [[ "$p" == /* ]] || p="${top%/}/$p"
        if [ -z "${best[$p]:-}" ] || [[ "$d" > "${best_date[$p]}" ]]; then
            best[$p]=$info best_date[$p]=$d best_trash[$p]=$t
        fi
    done
}

read_trash_for() {
    local dir top t
    dir=$(dirname -- "$1")
    if [ -z "${top_of[$dir]+set}" ]; then
        top_of[$dir]=$(df --output=target -- "$dir" 2>/dev/null | tail -n 1)
    fi
    top=${top_of[$dir]}
    for t in "$home_trash" ${top:+"$top/.Trash-$uid"} ${top:+"$top/.Trash/$uid"}; do
        [ -z "${SELL_TRASH_DIR:-}" ] || [ "$t" = "$home_trash" ] || continue
        [ -n "${read_trash[$t]:-}" ] && continue
        read_trash[$t]=1
        read_one "$t" "$top"
    done
}

for want in "$@"; do
    [[ "$want" == /* ]] || { status=1; continue; }
    read_trash_for "$want"
    info=${best[$want]:-}
    if [ -z "$info" ]; then status=1; continue; fi
    best[$want]=""
    src="${best_trash[$want]}/files/$(basename -- "$info" .trashinfo)"
    if [ -e "$want" ] || [ -L "$want" ]; then status=1; continue; fi
    if [ ! -e "$src" ] && [ ! -L "$src" ]; then status=1; continue; fi
    if mkdir -p -- "$(dirname -- "$want")" && mv -n -- "$src" "$want" && [ ! -e "$src" ] && [ ! -L "$src" ]; then
        rm -f -- "$info"
    else
        status=1
    fi
done
exit "$status"
