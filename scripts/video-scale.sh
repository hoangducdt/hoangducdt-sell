#!/usr/bin/env bash
set -euo pipefail

if [ "${1:-}" = --probe ]; then
    ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0:s=x -- "${2:?src}"
    exit
fi
if [ "${1:-}" = --prune ]; then
    dir=${2:?dir}; days=${3:?days}; cap=${4:-0}
    [[ "$days$cap" =~ ^[0-9]+$ ]] || { echo "video-scale: bad days / size" >&2; exit 2; }
    [ -d "$dir" ] || exit 0
    find "$dir" -maxdepth 1 \( -type f -o -type l \) -mtime +"$days" -delete
    find "$dir" -maxdepth 1 -type f -name '*.tmp.*' -mmin +60 -delete
    if [ "$cap" -gt 0 ]; then
        total=$(find "$dir" -maxdepth 1 -type f ! -name '*.tmp.*' -printf '%s\n' | awk '{ s += $1 } END { print s + 0 }')
        find "$dir" -maxdepth 1 -type f ! -name '*.tmp.*' -printf '%T@ %s %p\n' | sort -n | while read -r _ size f; do
            [ "$total" -gt $((cap * 1024 * 1024)) ] || break
            rm -f -- "$f"; total=$((total - size))
        done
    fi
    exit 0
fi
run() { if command -v setpriv >/dev/null; then setpriv --pdeathsig KILL -- "$@"; else "$@"; fi; }
mode=scale
if [ "${1:-}" = --still ]; then mode=still; shift; fi
if [ "${1:-}" = --check ]; then mode=check; shift; fi
src=${1:?src}; out=${2:?out}; W=${3:?W}; H=${4:?H}; fit=${5:-cover}
[[ "$W$H" =~ ^[0-9]+$ ]] && [ "$W" -gt 0 ] && [ "$H" -gt 0 ] || { echo "video-scale: bad size" >&2; exit 2; }
case "$fit" in
    cover)   vfit="scale=$W:$H:force_original_aspect_ratio=increase:flags=lanczos,crop=$W:$H" ;;
    contain) vfit="scale=$W:$H:force_original_aspect_ratio=decrease:flags=lanczos,pad=$W:$H:(ow-iw)/2:(oh-ih)/2:black" ;;
    blur)    vfit="split[a][b];[a]scale=$W:$H:force_original_aspect_ratio=increase,crop=$W:$H,boxblur=24:2,eq=brightness=-0.06[bg];[b]scale=$W:$H:force_original_aspect_ratio=decrease:flags=lanczos[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2" ;;
    *) echo "video-scale: bad fit" >&2; exit 2 ;;
esac
[ -f "$src" ] || { echo "video-scale: not found: $src" >&2; exit 1; }
jpg="$out.jpg"
[ "$mode" = still ] && jpg="$out"
still() {
    run ffmpeg -nostdin -v error -y -i "$1" -vf "$vfit" -frames:v 1 -q:v 3 "$jpg.tmp.jpg" \
        && mv -f -- "$jpg.tmp.jpg" "$jpg"
}
if [ "$mode" = still ]; then
    if [ -s "$jpg" ] && ! [ "$src" -nt "$jpg" ]; then touch -c -- "$jpg"; exit 0; fi
    mkdir -p -- "$(dirname "$jpg")"
    trap 'rm -f -- "$jpg.tmp.jpg"' EXIT
    still "$src"
    exit
fi
if [ -e "$out" ] && [ -s "$jpg" ] && ! [ "$src" -nt "$out" ] && ! [ "$src" -nt "$jpg" ]; then
    touch -h -c -- "$out" "$jpg"
    exit 0
fi
[ "$mode" = check ] && exit 1
mkdir -p -- "$(dirname "$out")"
tmp=$(mktemp -- "$out.tmp.XXXXXX.mp4")
trap 'rm -f -- "$tmp" "$jpg.tmp.jpg"' EXIT

IFS=x read -r sw sh < <(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0:s=x -- "$src")
[ -n "${sw:-}" ] && [ -n "${sh:-}" ] || { echo "video-scale: no video stream" >&2; exit 1; }
f=$(( W * 1000 / sw )); g=$(( H * 1000 / sh )); [ "$g" -gt "$f" ] && f=$g
same=$(( (W * sh * 100 / (H * sw) - 100) ))
if [ "$f" -ge 900 ] && { [ "$fit" = cover ] || [ "${same#-}" -le 1 ]; }; then
    rm -f -- "$out"
    ln -s -- "$src" "$out"
    still "$src"
    exit 0
fi
rm -f -- "$jpg"

enc=${VIDEO_SCALE_ENCODER:-}
if [ -z "$enc" ]; then
    if ffmpeg -hide_banner -v error -f lavfi -i nullsrc=s=256x256:d=0.1 -c:v h264_nvenc -f null - 2>/dev/null; then enc=h264_nvenc
    elif [ -e /dev/dri/renderD128 ] && ffmpeg -hide_banner -v error -vaapi_device /dev/dri/renderD128 -f lavfi -i nullsrc=s=256x256:d=0.1 -vf format=nv12,hwupload -c:v h264_vaapi -f null - 2>/dev/null; then enc=h264_vaapi
    else enc=libx264; fi
fi
vf="$vfit,setsar=1"
case "$enc" in
    h264_nvenc) set -- -vf "$vf,format=yuv420p" -c:v h264_nvenc -preset p5 -rc vbr -cq 21 -b:v 0 ;;
    h264_vaapi) set -- -vaapi_device /dev/dri/renderD128 -vf "$vf,format=nv12,hwupload" -c:v h264_vaapi -qp 21 ;;
    *)          set -- -vf "$vf,format=yuv420p" -c:v libx264 -preset faster -crf 20 ;;
esac
run nice -n 10 ffmpeg -nostdin -v error -y -i "$src" -an "$@" -movflags +faststart -f mp4 "$tmp"
mv -f -- "$tmp" "$out"
still "$out" || echo "video-scale: first frame failed (the copy is fine)" >&2
