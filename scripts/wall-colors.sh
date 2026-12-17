#!/usr/bin/env bash
# Sample a few pixels of each wallpaper for the picker's colour filter.
# stdin: one path per line. stdout: "<path>\t#RRGGBB #RRGGBB ..." per line.
# Runs at the lowest priority; a file that fails prints an empty sample list.
# shellcheck source=scripts/lib.sh
. "$(dirname "$0")/lib.sh"
renice -n 19 $$ >/dev/null 2>&1
ionice -c3 -p $$ >/dev/null 2>&1
# 6.72: `--size`: "<path>\t<W>x<H>" per line instead (headers only: identify -ping, ffprobe); empty if unreadable.
coder_of() {
    case "${1,,}" in
        *.jpg|*.jpeg) echo jpeg ;; *.png) echo png ;; *.webp) echo webp ;; *.bmp) echo bmp ;; *.gif) echo gif ;; *) return 1 ;;
    esac
}
if [ "${1:-}" = --size ]; then
    while IFS= read -r f; do
        [ -n "$f" ] || continue
        case "${f,,}" in
            *.mp4|*.webm|*.mkv|*.mov)
                wh=$(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=s=x:p=0 -- "$f" 2>/dev/null | head -n1) ;;
            *)
                if coder=$(coder_of "$f"); then wh=$(magick identify -ping -format '%wx%h' "$coder:${f}[0]" 2>/dev/null); else wh=""; fi ;;
        esac
        printf '%s\t%s\n' "$f" "$wh"
    done
    exit 0
fi
sample() { magick "jpeg:$1" -scale 6x6! -depth 8 txt:- 2>/dev/null | grep -o '#[0-9A-Fa-f]\{6\}' | tr '\n' ' '; }
while IFS= read -r f; do
    [ -n "$f" ] || continue
    case "${f,,}" in
        *.mp4|*.webm|*.mkv|*.mov)
            # (a frame of its own: ffmpegthumbnailer, else ffmpeg — the only way here used to be the first)
            fr=$(mktemp --suffix=.jpg) && sell_frame_of "$f" "$fr" 64 && hex=$(sample "$fr") || hex=""
            rm -f "$fr" ;;
        *)
            # Force the decoder from the extension: never let ImageMagick sniff the content
            # (a ".jpg" that is really SVG/MVG/MSL must not reach those coders).
            case "${f,,}" in
                *.jpg|*.jpeg) coder=jpeg ;; *.png) coder=png ;; *.webp) coder=webp ;;
                *.bmp) coder=bmp ;; *.gif) coder=gif ;; *) printf '%s\t\n' "$f"; continue ;;
            esac
            hex=$(magick -define jpeg:size=96x96 "$coder:${f}[0]" -scale 6x6! -depth 8 txt:- 2>/dev/null | grep -o '#[0-9A-Fa-f]\{6\}' | tr '\n' ' ') ;;
    esac
    printf '%s\t%s\n' "$f" "$hex"
done
