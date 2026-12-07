#!/usr/bin/env bash
# Sample a few pixels of each wallpaper for the picker's colour filter.
# stdin: one path per line. stdout: "<path>\t#RRGGBB #RRGGBB ..." per line.
# Runs at the lowest priority; a file that fails prints an empty sample list.
renice -n 19 $$ >/dev/null 2>&1
ionice -c3 -p $$ >/dev/null 2>&1
sample() { magick "jpeg:$1" -scale 6x6! -depth 8 txt:- 2>/dev/null | grep -o '#[0-9A-Fa-f]\{6\}' | tr '\n' ' '; }
while IFS= read -r f; do
    [ -n "$f" ] || continue
    case "${f,,}" in
        *.mp4|*.webm|*.mkv|*.mov)
            hex=$(ffmpegthumbnailer -i "$f" -o /dev/stdout -c jpeg -s 64 2>/dev/null | sample "-") ;;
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
