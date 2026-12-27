#!/usr/bin/env bash
set -euo pipefail
usage() { echo "login-look.sh <folder ending in /login-look> <config.json> <colors.json> <background|\"\"> <background.ext|\"\"> <picture|\"\"> <font family> <keyboard, key=value lines>   collects what the sign-in screen shows, as you" >&2; exit 2; }
[ "$#" = 8 ] && [ "$(basename -- "$1")" = login-look ] || usage
out=$1
umask 022
rm -rf -- "$out"
mkdir -p -- "$out"
if [ -s "$2" ]; then cp -L -- "$2" "$out/config.json"; else echo '{}' > "$out/config.json"; fi
if [ -s "$3" ]; then cp -L -- "$3" "$out/colors.json"; fi
if [ -n "$4" ]; then
    [ -f "$4" ] || { echo "background not found: $4" >&2; exit 1; }
    case $5 in background.[a-z0-9]*) ;; *) echo "bad background name: $5" >&2; exit 1 ;; esac
    cp -L -- "$4" "$out/$5"
fi
if [ -f "$6" ]; then cp -L -- "$6" "$out/face"; fi
if [ -n "$7" ]; then
    got=$("${LOGIN_FC_MATCH:-fc-match}" -f '%{family}\t%{file}' "$7" 2>/dev/null || true)
    case ",${got%%$'\t'*}," in *",$7,"*)
        f=${got#*$'\t'}
        case $f in
        "$HOME"/*.ttf | "$HOME"/*.otf | "$HOME"/*.ttc)
            mkdir -p -- "$out/fonts"
            while IFS= read -r -d '' one; do cp -L -- "$one" "$out/fonts/$(basename -- "$one" | tr -c 'A-Za-z0-9._\n-' _)"; done \
                < <("${LOGIN_FC_LIST:-fc-list}" ":family=$7" file | sed 's/: *$//' | head -n 24 | tr '\n' '\0')
            ;;
        esac ;;
    esac
fi
printf '%s\n' "$8" > "$out/input.txt"
