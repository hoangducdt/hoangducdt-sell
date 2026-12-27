#!/usr/bin/env bash
set -u
case "${1:-}" in
    right) deg=90 ;;
    left) deg=270 ;;
    *) echo "image-rotate.sh: right|left FILE…" >&2; exit 2 ;;
esac
shift
turn() {
    local order=(1 6 3 8) i
    for i in 0 1 2 3; do
        if [ "${order[$i]}" = "$1" ]; then
            if [ "$deg" = 90 ]; then echo "${order[$(((i + 1) % 4))]}"; else echo "${order[$(((i + 3) % 4))]}"; fi
            return
        fi
    done
    echo 1
}
status=0
for f in "$@"; do
    [[ "$f" == /* ]] && [ -f "$f" ] && [ ! -L "$f" ] || { status=3; continue; }
    mime=$(file -L -b --mime-type -- "$f" 2>/dev/null)
    dir=$(dirname -- "$f")
    tmp=$(mktemp "$dir/.sell-rot-XXXXXX") || { status=1; continue; }
    ok=1
    case "$mime" in
        image/jpeg)
            orient=$(exiv2 -q -K Exif.Image.Orientation -Pv -- "$f" 2>/dev/null)
            case "${orient:-1}" in
                1|3|6|8) ;;
                *) ok=0 ;;
            esac
            if [ "$ok" = 1 ] && ! jpegtran -copy all -perfect -rotate "$deg" -outfile "$tmp" "$f" 2>/dev/null; then
                next=$(turn "${orient:-1}")
                cp --preserve=mode -- "$f" "$tmp" && exiv2 -q -M "set Exif.Image.Orientation Short $next" -- "$tmp" 2>/dev/null || ok=0
            fi
            ;;
        image/png|image/bmp|image/x-ms-bmp|image/gif|image/tiff)
            ext="${mime#image/}"
            magick "$f" -rotate "$deg" "${ext/x-ms-/}:$tmp" 2>/dev/null || ok=0
            ;;
        *) ok=0 ;;
    esac
    if [ "$ok" = 1 ] && [ -s "$tmp" ] && chmod --reference="$f" -- "$tmp" && mv -f -- "$tmp" "$f"; then
        continue
    fi
    rm -f -- "$tmp"
    [ "$status" = 0 ] && status=3
done
exit "$status"
