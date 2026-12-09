# shellcheck shell=bash
# Helpers for the user-level scripts (gen-colors, scheme-previews, wall-colors): source with
#   . "$(dirname "$0")/lib.sh"
# Never from a root helper (sddm-install, plymouth-video run through pkexec from /usr/lib and must
# not read files the user can write — 5.70).

# sell_frame_of <video> <out.jpg> [size]: one frame of a video (ffmpegthumbnailer, else ffmpeg).
sell_frame_of() {
    local src="$1" out="$2" size="${3:-512}"
    ffmpegthumbnailer -i "$src" -o "$out" -s "$size" -t 10% >/dev/null 2>&1 && [ -s "$out" ] && return 0
    ffmpeg -loglevel error -y -ss 1 -i "$src" -frames:v 1 -vf "scale=${size}:-2" "$out" >/dev/null 2>&1 && [ -s "$out" ] && return 0
    ffmpeg -loglevel error -y -i "$src" -frames:v 1 -vf "scale=${size}:-2" "$out" >/dev/null 2>&1 && [ -s "$out" ]   # (shorter than 1 s)
}

# sell_atomic_put <file> <dest>: <dest> replaced by a copy of <file> at once (temp file in its folder,
# then rename), mode 0644 (mktemp's 0600 used to stick to colors.json).
sell_atomic_put() {
    local src="$1" dest="$2" t
    mkdir -p "$(dirname "$dest")" || return 1
    t="$(mktemp "$(dirname "$dest")/.$(basename "$dest").XXXXXX")" || return 1
    if cp "$src" "$t" && chmod 644 "$t" && mv -f "$t" "$dest"; then return 0; fi
    rm -f "$t"; return 1
}
