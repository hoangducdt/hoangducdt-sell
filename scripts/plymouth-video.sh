#!/usr/bin/env bash
set -euo pipefail
umask 022
usage() {
    cat <<'EOF'
Video boot splash: Plymouth script theme "hoangducdt-video" built from a video.
  plymouth-video.sh build <video> <dir> <seconds> <width> <fps> <.plymouth text> <script text> <key>
      (user) frames → <dir>/frame-N.png (palette PNG, scaled to <width>) + prompt-bg.png, the
      theme files, <key> in <dir>/.key; rewrites "N = …;" to the real frame count;
      prints "frames\t<n>" and "bytes\t<size>".
  plymouth-video.sh built <dir>     (user) "key/frames/bytes" of an earlier build (exit 14: none)
  plymouth-video.sh install <dir>   (root, via pkexec) copies frames + script to
      /usr/share/plymouth/themes/hoangducdt-video, writes the .plymouth itself, makes it the
      default (plymouth-set-default-theme -R: rebuilds every initramfs preset).
      Going back = pick another theme in Settings (other themes are never touched).
  plymouth-video.sh list            installed themes + their PNGs (+ the video theme's fps)
Exit codes (lib/plymouth.js errorKind): 10 no video, 11 ffmpeg failed, 12 too big,
13 not enough space in /boot, 14 not built.
PLYMOUTH_THEMES_DIR / PLYMOUTH_SET_DEFAULT / PLYMOUTH_BOOT_DIR / PLYMOUTH_MAX_BYTES / PLYMOUTH_COPY_SLACK /
PLYMOUTH_MIN_FREE_FACTOR override defaults (tests only; pkexec drops the environment).
EOF
}

THEME=hoangducdt-video
THEMES_DIR=${PLYMOUTH_THEMES_DIR:-/usr/share/plymouth/themes}
SET_DEFAULT=${PLYMOUTH_SET_DEFAULT:-plymouth-set-default-theme}
BOOT_DIR=${PLYMOUTH_BOOT_DIR:-/boot}
MAX_BYTES=${PLYMOUTH_MAX_BYTES:-83886080}
COPY_SLACK=${PLYMOUTH_COPY_SLACK:-16777216}
FREE_FACTOR=${PLYMOUTH_MIN_FREE_FACTOR:-4}
die() { local code=$1; shift; echo "plymouth-video: $*" >&2; exit "$code"; }
frames_in() { find "$1" -maxdepth 1 -name 'frame-*.png' | wc -l; }

# shellcheck disable=SC2016
ARCHIVE_REGULAR='cd -- "$1" && find . -mindepth 1 \( -type f -o -type d \) -printf "%P\0" | tar --null --no-recursion -T - -cf -'
copy_as_caller() {
    local src=$1 dst=$2 most=$3 uid gid
    uid=${PKEXEC_UID:-${SUDO_UID:-$(stat -c %u -- "$src")}}
    mkdir -m 700 -- "$dst" || return 1
    if [ "${SELL_TEST_EUID:-$(id -u)}" = 0 ] && [ "$uid" != 0 ]; then
        gid=$(getent passwd "$uid" | cut -d: -f4 || true); gid=${gid:-$(stat -c %g -- "$src")}
        setpriv --reuid="$uid" --regid="$gid" --clear-groups -- bash -c "$ARCHIVE_REGULAR" archive "$src"
    else
        bash -c "$ARCHIVE_REGULAR" archive "$src"
    fi | { head -c "$most"; [ "$(head -c 1 | wc -c)" = 0 ] || exit 3; } | (umask 077; tar -C "$dst" -xf - --no-same-owner --no-same-permissions) || {
        local st=("${PIPESTATUS[@]}")
        rm -rf -- "$dst"
        [ "${st[1]}" != 3 ] || return 3
        return 1
    }
    [ -z "$(find "$dst" ! -type f ! -type d -print -quit)" ] || { rm -rf -- "$dst"; return 1; }
}

case "${1:-}" in
build)
    video=${2:?video}; dir=${3:?dir}; sec=${4:?seconds}; width=${5:?width}; fps=${6:?fps}; key=${9-}
    [ "$(basename "$dir")" = "$THEME" ] || die 1 "build dir must end in /$THEME"
    [ -f "$video" ] || die 10 "video not found: $video"
    [[ "$sec$width$fps" =~ ^[0-9]+$ ]] || die 1 "seconds/width/fps must be numbers"
    rm -rf -- "$dir"
    mkdir -p -- "$dir"
    pal="$dir/.palette.png"
    vf="fps=$fps,scale=$width:-2:flags=lanczos"
    ffmpeg -nostdin -v error -y -t "$sec" -i "$video" -an -vf "$vf,palettegen=max_colors=256:stats_mode=full" -frames:v 1 "$pal" \
        && ffmpeg -nostdin -v error -t "$sec" -i "$video" -i "$pal" -an \
            -lavfi "[0:v]${vf}[v];[v][1:v]paletteuse=dither=sierra2_4a" -start_number 0 "$dir/frame-%d.png" \
        || die 11 "ffmpeg failed"
    rm -f -- "$pal"
    ffmpeg -nostdin -v error -f lavfi -i "color=c=black@0.6:s=64x16,format=rgba" -frames:v 1 "$dir/prompt-bg.png" || die 11 "ffmpeg failed"
    n=$(frames_in "$dir")
    [ "$n" -gt 0 ] || die 11 "ffmpeg produced no frames"
    printf '%s' "$7" > "$dir/$THEME.plymouth"
    printf '%s' "$8" | sed "s/^N = [0-9]*;/N = $n;/" > "$dir/$THEME.script"
    printf '%s' "$key" > "$dir/.key"
    printf 'frames\t%s\nbytes\t%s\n' "$n" "$(du -sb -- "$dir" | cut -f1)"
    ;;
built)
    dir=${2:?dir}
    [ -f "$dir/.key" ] && [ -f "$dir/frame-0.png" ] || exit 14
    printf 'key\t%s\nframes\t%s\nbytes\t%s\n' "$(cat -- "$dir/.key")" "$(frames_in "$dir")" "$(du -sb -- "$dir" | cut -f1)"
    ;;
install)
    dir=${2:?dir}
    [ -L "$dir" ] && die 1 "build dir is a symlink: $dir"
    [ -f "$dir/$THEME.script" ] && [ -f "$dir/frame-0.png" ] || die 14 "not a built theme: $dir"
    mkdir -p -- "$THEMES_DIR"
    src="$THEMES_DIR/.$THEME.src"
    rm -rf -- "$src"
    trap 'rm -rf -- "$src"' EXIT
    copy_as_caller "$dir" "$src" "$((MAX_BYTES + COPY_SLACK))" || { rc=$?; [ "$rc" != 3 ] || die 12 "build dir too large (over $((MAX_BYTES + COPY_SLACK)) bytes): $dir"; die 1 "build dir changed while copying, or holds something other than files and folders: $dir"; }
    [ -f "$src/$THEME.script" ] && [ -f "$src/frame-0.png" ] || die 14 "not a built theme: $dir"
    bytes=$(find "$src" -maxdepth 1 -type f \( -name 'frame-[0-9]*.png' -o -name "$THEME.script" \) -exec cat -- {} + | wc -c)
    [ "$bytes" -le "$MAX_BYTES" ] || die 12 "frames too big: $bytes bytes"
    if [ -d "$BOOT_DIR" ]; then
        free=$(( $(df -Pk -- "$BOOT_DIR" | awk 'NR==2 {print $4}') * 1024 ))
        [ "$free" -ge $(( bytes * FREE_FACTOR )) ] || die 13 "not enough space in $BOOT_DIR"
    fi
    tmp="$THEMES_DIR/.$THEME.new"
    rm -rf -- "$tmp"
    mkdir -- "$tmp"
    find "$src" -maxdepth 1 -type f \( -name 'frame-[0-9]*.png' -o -name 'prompt-bg.png' -o -name "$THEME.script" \) -exec cp -P -- {} "$tmp/" \;
    cat > "$tmp/$THEME.plymouth" <<EOF
[Plymouth Theme]
Name=$THEME
Description=Video boot splash (Hoàng Đức Sell, Settings → Date, time & startup)
ModuleName=script

[script]
ImageDir=/usr/share/plymouth/themes/$THEME
ScriptFile=/usr/share/plymouth/themes/$THEME/$THEME.script
EOF
    chmod -R u=rwX,go=rX -- "$tmp"
    prev=$("$SET_DEFAULT" 2>/dev/null || true)
    old="$THEMES_DIR/.$THEME.old"
    rm -rf -- "$old"
    [ -d "$THEMES_DIR/$THEME" ] && mv -- "$THEMES_DIR/$THEME" "$old"
    mv -- "$tmp" "$THEMES_DIR/$THEME"
    if ! "$SET_DEFAULT" -R "$THEME"; then
        rm -rf -- "${THEMES_DIR:?}/$THEME"
        [ -d "$old" ] && mv -- "$old" "$THEMES_DIR/$THEME"
        if [ -n "$prev" ] && ! "$SET_DEFAULT" -R "$prev"; then
            die 16 "initramfs rebuild failed, and so did setting the previous boot splash ($prev) again — run: sudo plymouth-set-default-theme -R $prev"
        fi
        die 15 "initramfs rebuild failed — the previous boot splash ($prev) was put back"
    fi
    rm -rf -- "$old"
    ;;
list)
    command -v "$SET_DEFAULT" >/dev/null || exit 3
    printf 'current\t%s\n' "$("$SET_DEFAULT")"
    for t in "$THEMES_DIR"/*/; do
        n=$(basename "$t")
        [ -f "$t$n.plymouth" ] || continue
        printf 'theme\t%s\n' "$n"
        if [ "$n" = "$THEME" ] && [ -f "$t$n.script" ]; then
            printf 'fps\t%s\t%s\n' "$n" "$(sed -n 's/^FPS = \([0-9]*\);/\1/p' "$t$n.script" | head -1)"
        fi
        for p in "$t"*.png; do [ -f "$p" ] && printf 'png\t%s\t%s\n' "$n" "$(basename "$p")"; done
    done
    exit 0
    ;;
*) usage; exit 2 ;;
esac
