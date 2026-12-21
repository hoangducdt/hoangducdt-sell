# shellcheck shell=bash

sell_frame_of() {
    local src="$1" out="$2" size="${3:-512}"
    ffmpegthumbnailer -i "$src" -o "$out" -s "$size" -t 10% >/dev/null 2>&1 && [ -s "$out" ] && return 0
    ffmpeg -loglevel error -y -ss 1 -i "$src" -frames:v 1 -vf "scale=${size}:-2" "$out" >/dev/null 2>&1 && [ -s "$out" ] && return 0
    ffmpeg -loglevel error -y -i "$src" -frames:v 1 -vf "scale=${size}:-2" "$out" >/dev/null 2>&1 && [ -s "$out" ]
}

sell_atomic_put() {
    local src="$1" dest="$2" t
    mkdir -p "$(dirname "$dest")" || return 1
    t="$(mktemp "$(dirname "$dest")/.$(basename "$dest").XXXXXX")" || return 1
    if cp "$src" "$t" && chmod 644 "$t" && mv -f "$t" "$dest"; then return 0; fi
    rm -f "$t"; return 1
}
