#!/usr/bin/env bash
set -u
uid=$(id -u)
home_trash="${XDG_DATA_HOME:-$HOME/.local/share}/Trash"
decode() { local s=${1//\\/\\\\}; printf '%b' "${s//%/\\x}"; }
status=0
for want in "$@"; do
    [[ "$want" == /* ]] || { status=1; continue; }
    top=$(df --output=target -- "$(dirname -- "$want")" 2>/dev/null | tail -n 1)
    best="" best_date="" best_trash=""
    for t in "$home_trash" ${top:+"$top/.Trash-$uid"} ${top:+"$top/.Trash/$uid"}; do
        [ -d "$t/info" ] || continue
        for info in "$t/info"/*.trashinfo; do
            [ -f "$info" ] || continue
            p=$(sed -n 's/^Path=//p' "$info" | head -n 1)
            d=$(sed -n 's/^DeletionDate=//p' "$info" | head -n 1)
            p=$(decode "$p")
            [[ "$p" == /* ]] || p="${top%/}/$p"
            [ "$p" = "$want" ] || continue
            if [ -z "$best" ] || [[ "$d" > "$best_date" ]]; then best=$info best_date=$d best_trash=$t; fi
        done
    done
    if [ -z "$best" ]; then status=1; continue; fi
    src="$best_trash/files/$(basename -- "$best" .trashinfo)"
    if [ -e "$want" ] || [ -L "$want" ]; then status=1; continue; fi
    if [ ! -e "$src" ] && [ ! -L "$src" ]; then status=1; continue; fi
    if mkdir -p -- "$(dirname -- "$want")" && mv -n -- "$src" "$want" && [ ! -e "$src" ] && [ ! -L "$src" ]; then
        rm -f -- "$best"
    else
        status=1
    fi
done
exit "$status"
