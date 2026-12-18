#!/usr/bin/env bash
# Login screen theme (SDDM) "hoangducdt".
#   sddm-install.sh stage <dir> <theme.conf.user text> <background file|""> <copied name|"">
#       (user) copies sddm/hoangducdt into <dir> with the settings + background — what the
#       greeter will see; also what the preview (--test-mode) runs on.
#   sddm-install.sh preview <dir>        (user) sddm-greeter-qt6 --test-mode on a staged theme
#   sddm-install.sh install <dir> <0|1>  (root, via pkexec) copies a staged theme to
#       /usr/share/sddm/themes/hoangducdt and selects it in /etc/sddm.conf.d/hoangducdt.conf
#       (1 = also turn on the Qt virtual keyboard input method). Other themes are not touched.
#       The theme's numlock=true also turns NumLock on in weston, the greeter's compositor (weston.ini).
#   sddm-install.sh restore              (root) removes both (and that weston.ini) → SDDM uses the previous theme again
#   sddm-install.sh status               SDDM config files in read order + flags (lib/sddm.js parseStatus)
# SDDM_THEMES_DIR / SDDM_CONF_DIR / SDDM_MAIN_CONF / SDDM_LIB_CONF_DIR / SDDM_WESTON_INI override the system
# paths (tests only; pkexec drops the environment, so the real install always uses them).
set -euo pipefail

THEME=hoangducdt
THEMES_DIR=${SDDM_THEMES_DIR:-/usr/share/sddm/themes}
CONF_DIR=${SDDM_CONF_DIR:-/etc/sddm.conf.d}
MAIN_CONF=${SDDM_MAIN_CONF:-/etc/sddm.conf}
LIB_CONF_DIR=${SDDM_LIB_CONF_DIR:-/usr/lib/sddm/sddm.conf.d}
# the greeter runs in weston (kiosk), which reads none of niri's settings: its NumLock comes from
# weston.ini [keyboard] numlock-on, searched in /etc/xdg/weston (the theme's numlock= says which)
WESTON_INI=${SDDM_WESTON_INI:-/etc/xdg/weston/weston.ini}
WESTON_MARK="# Written by Hoàng Đức Sell (Settings → Login): NumLock on the login screen. Delete to turn it off."
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/sddm/$THEME"
die() { echo "sddm-install: $*" >&2; exit 1; }

# Read a folder the user controls AS THE USER (audit 3 R2#1/R2#2): root following the user's paths
# could be made to copy any file (a subfolder or file swapped for a symlink mid-copy) and install it
# world-readable. tar -c runs with the caller's uid; root only unpacks the stream into its own
# folder (links / special files in it are checked or skipped afterwards). Same function in
# sddm-install.sh and plymouth-video.sh (standalone root helpers). SELL_TEST_EUID: tests only
# (pkexec and sudo drop the environment).
# only regular files and folders are asked for (names NUL-separated, so any file name is safe —
# 4.22 B5) — but the TYPES in the stream are whatever tar -c saw, and a FUSE mount of the caller's
# can show find a file and tar a device: so root unpacks into a fresh folder only root can enter
# (0700, umask 077) and refuses anything but files and folders there before the copy is used —
# a device node made in it is never reachable by the caller (audit 5 R2#1)
# shellcheck disable=SC2016  # (on purpose: $1 is expanded by the inner bash -c, which gets the folder as $1)
ARCHIVE_REGULAR='cd -- "$1" && find . -mindepth 1 \( -type f -o -type d \) -printf "%P\0" | tar --null --no-recursion -T - -cf -'
copy_as_caller() {
    local src=$1 dst=$2 uid gid
    uid=${PKEXEC_UID:-${SUDO_UID:-$(stat -c %u -- "$src")}}
    mkdir -m 700 -- "$dst" || return 1
    if [ "${SELL_TEST_EUID:-$(id -u)}" = 0 ] && [ "$uid" != 0 ]; then
        gid=$(getent passwd "$uid" | cut -d: -f4 || true); gid=${gid:-$(stat -c %g -- "$src")}
        setpriv --reuid="$uid" --regid="$gid" --clear-groups -- bash -c "$ARCHIVE_REGULAR" archive "$src"
    else
        bash -c "$ARCHIVE_REGULAR" archive "$src"
    fi | (umask 077; tar -C "$dst" -xf - --no-same-owner --no-same-permissions) || return 1
    [ -z "$(find "$dst" ! -type f ! -type d -print -quit)" ] || { rm -rf -- "$dst"; return 1; }
}

# on (1) writes our weston.ini, off (0) removes it (weston's default: off); a weston.ini that isn't
# ours (no mark on its first line) is left as it is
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
    # the shell's logic the greeter shares (it can't read lib/): the LCD clock's segment geometry
    # (LcdClock.qml) and the date formats / names (Main.qml)
    cp -- "$SRC/../../lib/segments.js" "$dir/segments.js"
    cp -- "$SRC/../../lib/datefmt.js" "$dir/datefmt.js"
    if [ -n "$bg" ]; then
        [ -f "$bg" ] || die "background not found: $bg"
        case "$name" in background.[A-Za-z0-9]*) ;; *) die "bad background name: $name" ;; esac
        cp -- "$bg" "$dir/$name"
    fi
    # The greeter runs as the sddm user: a font installed only in this user's home is invisible
    # to it, so the file goes into the theme (Main.qml loads it with a FontLoader).
    family=$(sed -n 's/^font="\(.*\)"$/\1/p' "$dir/theme.conf.user" | head -n1)
    if [ -n "$family" ]; then
        # fc-match always answers with something: copy only when it is the family asked for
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
    # never left behind: closes itself after 10 min. ✕ / Esc in the theme: the greeter connects
    # nothing to Qt.quit(), so the theme logs "sell-preview: close" (the greeter logs to the
    # journal) and the follower below ends it (no journal: only the 10 min)
    timeout 600 sddm-greeter-qt6 --test-mode --theme "$dir" & g=$!
    j=""
    if command -v journalctl >/dev/null; then
        exec 3< <(exec journalctl --user -f -n0 -o cat SYSLOG_IDENTIFIER=sddm-greeter-qt6)
        j=$!
        { grep -qm1 -F 'sell-preview: close' <&3 && kill "$g" 2>/dev/null; } &
        exec 3<&-
    fi
    # the greeter gone (✕, timeout, Settings stopping this): the follower too (grep then sees EOF)
    stop() { kill "$g" 2>/dev/null || true; [ -z "$j" ] || kill "$j" 2>/dev/null || true; }
    trap stop EXIT
    trap 'exit 143' TERM INT
    wait "$g" || true
    ;;
install)
    dir=${2:?dir}; vkb=${3:-0}
    [ -L "$dir" ] && die "stage dir is a symlink: $dir"
    is_staged "$dir" || die "not a staged theme: $dir"
    # no link inside: the installed theme would point back at a file the user can still change
    # (the greeter runs its QML) — checked here to fail early, and again on the copy below
    [ -z "$(find "$dir" ! -type f ! -type d -print -quit)" ] || die "symlink or special file in the stage (only files and folders): $dir"
    # a theme staged for the preview refuses every login: never install one
    grep -q '^preview="\?true' "$dir/theme.conf.user" 2>/dev/null && die "staged for the preview, not for install: $dir"
    mkdir -p -- "$THEMES_DIR" "$CONF_DIR"
    tmp="$THEMES_DIR/.$THEME.new"
    rm -rf -- "$tmp"
    # (a copy that fails half-way — the stage changed while read — leaves nothing behind)
    copy_as_caller "$dir" "$tmp" || { rm -rf -- "$tmp"; die "stage changed while copying: $dir"; }
    # the checks above ran on the user's folder, which they can still change: the root-owned copy
    # is what gets installed, so it is checked again — only files and folders (no link swapped in
    # meanwhile, no FIFO/device), still a staged theme, not one staged for the preview
    bad() { rm -rf -- "$tmp"; die "$1"; }
    [ -d "$tmp" ] && ! [ -L "$tmp" ] || bad "stage dir changed while copying: $dir"
    [ -z "$(find "$tmp" ! -type f ! -type d -print -quit)" ] || bad "symlink or special file in the stage (only files and folders): $dir"
    is_staged "$tmp" || bad "not a staged theme: $dir"
    grep -q '^preview="\?true' "$tmp/theme.conf.user" 2>/dev/null && bad "staged for the preview, not for install: $dir"
    chmod -R u=rwX,go=rX -- "$tmp"
    rm -rf -- "${THEMES_DIR:?}/$THEME"
    mv -- "$tmp" "$THEMES_DIR/$THEME"
    {
        echo "# Written by Hoàng Đức Sell (Settings → Login). Delete this file to go back to the previous theme."
        echo "[Theme]"
        echo "Current=$THEME"
        if [ "$vkb" = 1 ]; then printf '\n[General]\nInputMethod=qtvirtualkeyboard\n'; fi
    } > "$CONF_DIR/$THEME.conf"
    chmod 644 -- "$CONF_DIR/$THEME.conf"
    # (read from the root-owned copy just installed, not from the user's stage)
    if grep -q '^numlock="\?true' "$THEMES_DIR/$THEME/theme.conf.user" 2>/dev/null; then weston_numlock 1; else weston_numlock 0; fi
    ;;
restore)
    weston_numlock 0
    rm -f -- "$CONF_DIR/$THEME.conf"
    rm -rf -- "${THEMES_DIR:?}/$THEME"
    ;;
status)
    # SDDM reads /usr/lib/sddm/sddm.conf.d/*, then /etc/sddm.conf.d/*, then /etc/sddm.conf; last wins.
    for f in "$LIB_CONF_DIR"/*.conf "$CONF_DIR"/*.conf "$MAIN_CONF"; do
        [ -f "$f" ] && [ -r "$f" ] || continue
        printf 'file\t%s\n' "$f"; cat -- "$f"; echo
    done
    [ -f "$THEMES_DIR/$THEME/Main.qml" ] && printf 'flag\tinstalled\n'
    # the settings the installed theme was applied with (Settings → Login: "not applied yet")
    if [ -f "$THEMES_DIR/$THEME/theme.conf.user" ] && [ -r "$THEMES_DIR/$THEME/theme.conf.user" ]; then
        printf 'installedconf\n'; cat -- "$THEMES_DIR/$THEME/theme.conf.user"; echo
    fi
    [ -d /usr/lib/qt6/qml/QtQuick/VirtualKeyboard ] && printf 'flag\tvkb\n'
    true
    ;;
*) sed -n '2,14p' "$0"; exit 2 ;;
esac
