#!/usr/bin/env bash
set -euo pipefail
umask 022
usage() {
    cat <<'EOF'
Login screen theme (SDDM) "hoangducdt".
  sddm-install.sh stage <dir> <theme.conf.user text> <background file|""> <copied name|"">
      (user) copies sddm/hoangducdt into <dir> with the settings + background — what the
      greeter will see; also what the preview (--test-mode) runs on.
  sddm-install.sh preview <dir>        (user) sddm-greeter-qt6 --test-mode on a staged theme
  sddm-install.sh install <dir> <0|1>  (root, via pkexec) copies a staged theme to
      /usr/share/sddm/themes/hoangducdt and selects it in /etc/sddm.conf.d/hoangducdt.conf
      (1 = also turn on the Qt virtual keyboard input method). Other themes are not touched.
      The theme's numlock=true also turns NumLock on in weston, the greeter's compositor (weston.ini).
  sddm-install.sh restore              (root) removes both (and that weston.ini) → SDDM uses the previous theme again
  sddm-install.sh status               SDDM config files in read order + flags (lib/sddm.js parseStatus)
SDDM_THEMES_DIR / SDDM_CONF_DIR / SDDM_MAIN_CONF / SDDM_LIB_CONF_DIR / SDDM_WESTON_INI / SDDM_MAX_BYTES override the system
paths (tests only; pkexec drops the environment, so the real install always uses them).
EOF
}

THEME=hoangducdt
THEMES_DIR=${SDDM_THEMES_DIR:-/usr/share/sddm/themes}
CONF_DIR=${SDDM_CONF_DIR:-/etc/sddm.conf.d}
MAIN_CONF=${SDDM_MAIN_CONF:-/etc/sddm.conf}
LIB_CONF_DIR=${SDDM_LIB_CONF_DIR:-/usr/lib/sddm/sddm.conf.d}
WESTON_INI=${SDDM_WESTON_INI:-/etc/xdg/weston/weston.ini}
MAX_BYTES=${SDDM_MAX_BYTES:-536870912}
WESTON_MARK="# Written by Hoàng Đức Sell (Settings → Login): NumLock on the login screen. Delete to turn it off."
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/sddm/$THEME"
die() { echo "sddm-install: $*" >&2; exit 1; }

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

weston_numlock() {
    if [ -e "$WESTON_INI" ] || [ -L "$WESTON_INI" ]; then
        { [ -f "$WESTON_INI" ] && ! [ -L "$WESTON_INI" ] && [ "$(head -n1 -- "$WESTON_INI")" = "$WESTON_MARK" ]; } || return 0
    fi
    if [ "$1" = 1 ]; then
        mkdir -p -- "$(dirname -- "$WESTON_INI")"
        printf '%s\n[keyboard]\nnumlock-on=true\n' "$WESTON_MARK" > "$WESTON_INI.new"
        chmod 644 -- "$WESTON_INI.new"
        mv -f -- "$WESTON_INI.new" "$WESTON_INI"
    else
        rm -f -- "$WESTON_INI"
    fi
}

is_staged() { [ -f "$1/Main.qml" ] && [ -f "$1/metadata.desktop" ] && grep -q '^MainScript=Main.qml' "$1/metadata.desktop"; }

case "${1:-}" in
stage)
    dir=${2:?dir}; conf=${3-}; bg=${4-}; name=${5-}
    [ "$(basename "$dir")" = "$THEME" ] || die "stage dir must end in /$THEME"
    rm -rf -- "$dir"
    mkdir -p -- "$(dirname "$dir")"
    cp -R -- "$SRC" "$dir"
    printf '%s' "$conf" > "$dir/theme.conf.user"
    cp -- "$SRC/../../lib/segments.js" "$dir/segments.js"
    cp -- "$SRC/../../lib/datefmt.js" "$dir/datefmt.js"
    if [ -n "$bg" ]; then
        [ -f "$bg" ] || die "background not found: $bg"
        case "$name" in background.[A-Za-z0-9]*) ;; *) die "bad background name: $name" ;; esac
        cp -- "$bg" "$dir/$name"
    fi
    family=$(sed -n 's/^font="\(.*\)"$/\1/p' "$dir/theme.conf.user" | head -n1)
    if [ -n "$family" ]; then
        got=$("${SDDM_FC_MATCH:-fc-match}" -f '%{family}' "$family" 2>/dev/null || true)
        case ",$got," in *",$family,"*) ff=$("${SDDM_FC_MATCH:-fc-match}" -f '%{file}' "$family" 2>/dev/null || true) ;; *) ff="" ;; esac
        case "$ff" in
            "$HOME"/*.ttf|"$HOME"/*.otf|"$HOME"/*.TTF|"$HOME"/*.OTF)
                ext=${ff##*.}; ext=$(printf '%s' "$ext" | tr 'A-Z' 'a-z')
                if [ -f "$ff" ] && cp -- "$ff" "$dir/font.$ext"; then printf 'fontFile="font.%s"\n' "$ext" >> "$dir/theme.conf.user"; fi ;;
        esac
    fi
    ;;
preview)
    dir=${2:?dir}
    is_staged "$dir" || die "not a staged theme: $dir"
    timeout 600 sddm-greeter-qt6 --test-mode --theme "$dir" & g=$!
    j=""
    if command -v journalctl >/dev/null; then
        exec 3< <(exec journalctl --user -f -n0 -o cat SYSLOG_IDENTIFIER=sddm-greeter-qt6)
        j=$!
        { grep -qm1 -F 'sell-preview: close' <&3 && kill "$g" 2>/dev/null; } &
        exec 3<&-
    fi
    stop() { kill "$g" 2>/dev/null || true; [ -z "$j" ] || kill "$j" 2>/dev/null || true; }
    trap stop EXIT
    trap 'exit 143' TERM INT
    wait "$g" || true
    ;;
install)
    dir=${2:?dir}; vkb=${3:-0}
    [ -L "$dir" ] && die "stage dir is a symlink: $dir"
    is_staged "$dir" || die "not a staged theme: $dir"
    [ -z "$(find "$dir" ! -type f ! -type d -print -quit)" ] || die "symlink or special file in the stage (only files and folders): $dir"
    grep -q '^preview="\?true' "$dir/theme.conf.user" 2>/dev/null && die "staged for the preview, not for install: $dir"
    mkdir -p -- "$THEMES_DIR" "$CONF_DIR"
    tmp="$THEMES_DIR/.$THEME.new"
    rm -rf -- "$tmp"
    copy_as_caller "$dir" "$tmp" "$MAX_BYTES" || { rc=$?; rm -rf -- "$tmp"; [ "$rc" != 3 ] || die "stage too large (over $MAX_BYTES bytes): $dir"; die "stage changed while copying: $dir"; }
    bad() { rm -rf -- "$tmp"; die "$1"; }
    [ -d "$tmp" ] && ! [ -L "$tmp" ] || bad "stage dir changed while copying: $dir"
    [ -z "$(find "$tmp" ! -type f ! -type d -print -quit)" ] || bad "symlink or special file in the stage (only files and folders): $dir"
    is_staged "$tmp" || bad "not a staged theme: $dir"
    grep -q '^preview="\?true' "$tmp/theme.conf.user" 2>/dev/null && bad "staged for the preview, not for install: $dir"
    chmod -R u=rwX,go=rX -- "$tmp"
    if [ -d "$THEMES_DIR/$THEME" ] && ! [ -L "$THEMES_DIR/$THEME" ]; then
        mv -T --exchange -- "$tmp" "$THEMES_DIR/$THEME"
        rm -rf -- "$tmp"
    else
        rm -rf -- "${THEMES_DIR:?}/$THEME"
        mv -T -- "$tmp" "$THEMES_DIR/$THEME"
    fi
    {
        echo "# Written by Hoàng Đức Sell (Settings → Login). Delete this file to go back to the previous theme."
        echo "[Theme]"
        echo "Current=$THEME"
        if [ "$vkb" = 1 ]; then printf '\n[General]\nInputMethod=qtvirtualkeyboard\n'; fi
    } > "$CONF_DIR/$THEME.conf"
    chmod 644 -- "$CONF_DIR/$THEME.conf"
    if grep -q '^numlock="\?true' "$THEMES_DIR/$THEME/theme.conf.user" 2>/dev/null; then weston_numlock 1; else weston_numlock 0; fi
    ;;
restore)
    weston_numlock 0
    rm -f -- "$CONF_DIR/$THEME.conf"
    rm -rf -- "${THEMES_DIR:?}/$THEME"
    ;;
status)
    for f in "$LIB_CONF_DIR"/*.conf "$CONF_DIR"/*.conf "$MAIN_CONF"; do
        [ -f "$f" ] && [ -r "$f" ] || continue
        printf 'file\t%s\n' "$f"; cat -- "$f"; echo
    done
    [ -f "$THEMES_DIR/$THEME/Main.qml" ] && printf 'flag\tinstalled\n'
    if [ -f "$THEMES_DIR/$THEME/theme.conf.user" ] && [ -r "$THEMES_DIR/$THEME/theme.conf.user" ]; then
        printf 'installedconf\n'; cat -- "$THEMES_DIR/$THEME/theme.conf.user"; echo
    fi
    [ -d /usr/lib/qt6/qml/QtQuick/VirtualKeyboard ] && printf 'flag\tvkb\n'
    true
    ;;
*) usage; exit 2 ;;
esac
