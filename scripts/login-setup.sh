#!/usr/bin/env bash
set -euo pipefail
usage() {
    cat <<'EOF'
Makes Sell's login manager the sign-in screen of this computer, step by step; a step that fails stops
here and the sign-in screen used until now stays.
  login-setup.sh            build, install, look (when there is none yet), turn on from the next start
  login-setup.sh --update   the newer version that came with the shell, only where it is installed already
  login-setup.sh --check    stale = --update has something to do; move = SDDM still signs people in with the theme
                            earlier versions of the shell gave it: run it without an argument
Started from a folder only root can write, it builds where only root can write too.
SELL_SYSROOT, SELL_LOGIN_BUILD, SELL_LOGIN_SEALED, SELL_LOGIN_TMP: tests only.
EOF
}

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
[ -n "${NODE_TEST_CONTEXT:-}" ] || unset SELL_SYSROOT SELL_LOGIN_ROOT SELL_LOGIN_BUILD SELL_LOGIN_SEALED SELL_LOGIN_TMP
sys=${SELL_SYSROOT:-}
[ -z "$sys" ] || export SELL_LOGIN_ROOT="$sys"
ctl=$sys/usr/lib/hoangducdt/login-ctl
cache=${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt
config=${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt/config.json
colors=${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/colors.json
old_theme=$sys/usr/share/sddm/themes/hoangducdt
want=$(head -n1 -- "$here/../login/VERSION")
want_content=$(bash "$here/login-build.sh" --want)
moving=${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/login-moving
fail() { echo "login-setup: $*" >&2; exit 1; }

content="" broken_content="" installed=0 broken=0 on=0 off=0 look=0 running=0
read_status() {
    local k v
    while IFS='=' read -r k v; do
        if [[ "$v" =~ ^[0-9a-f]{64}$ ]]; then
            case $k in content) content=$v ;; brokencontent) broken_content=$v ;; esac
            continue
        fi
        [[ "$v" =~ ^[0-9]{1,9}$ ]] || continue
        case $k in version) installed=$v ;; broken) broken=$v ;; on) on=$v ;; off) off=$v ;; look) look=$v ;; running) running=$v ;; esac
    done < <("$ctl" status 2>/dev/null)
}
setting() { jq -r "$1 // empty | strings" "$config" 2>/dev/null | head -n1 || true; }
newer() {
    [ "$installed" -le "$want" ] && [ "$content" != "$want_content" ] || return 1
    if [ -n "$broken_content" ]; then [ "$broken_content" != "$want_content" ]; else [ "$broken" != "$want" ]; fi
}
leftovers() { [ "$on$running" = 11 ] && { [ -e "$sys/etc/sddm.conf.d/hoangducdt.conf" ] || [ -d "$old_theme" ]; }; }

on_old_theme() {
    { [ "$installed" = 0 ] || { [ "$on$off" = 00 ] && [ -e "$moving" ]; }; } && [ -d "$old_theme" ] && [ -e "$sys/etc/sddm.conf.d/hoangducdt.conf" ] \
        && [ "$(basename -- "$(readlink -- "$sys/etc/systemd/system/display-manager.service" 2>/dev/null)")" = sddm.service ]
}
sealed() {
    [ -z "${SELL_LOGIN_SEALED:-}" ] || { [ "$SELL_LOGIN_SEALED" = 1 ]; return; }
    local repo=${here%/*}
    [ "$(stat -c %u -- "$repo")" = 0 ] && ! [ -w "$repo" ] || return 1
    [ -z "$(find "$repo" \( ! -uid 0 -o ! -type l -perm /022 \) -print -quit)" ]
}
built=""
trap drop_build EXIT
drop_build() { case "$built" in */sell-login.??????) sudo rm -rf --one-file-system -- "$built" ;; esac; built=""; }

install_version() {
    local out build=${SELL_LOGIN_BUILD:-$here/login-build.sh}
    if sealed; then
        built=$(sudo mktemp -d -p "${SELL_LOGIN_TMP:-/var/tmp}" sell-login.XXXXXX)
        sudo chmod 755 -- "$built"
        out=$(sudo env -i PATH=/usr/bin:/bin HOME="$built" TMPDIR="$built" XDG_CACHE_HOME="$built" bash "$build" "$built/login-stage" </dev/null 2>&1) || fail "${out##*$'\n'}"
        sudo "$ctl" install "$built/login-stage"
        drop_build
        return
    fi
    out=$(bash "$build" "$cache/login-stage" </dev/null 2>&1) || fail "${out##*$'\n'}"
    sudo "$ctl" install "$cache/login-stage"
    rm -rf -- "$cache/login-stage"
}
numlock_on() {
    local set
    set=$(jq -r '.niri.input.keyboard.numlock | booleans' "$config" 2>/dev/null || true)
    [ -z "$set" ] || { [ "$set" = true ]; return; }
    grep -qsx '# Written by Hoàng Đức Sell (Settings → Login): NumLock.*' "$sys/etc/xdg/weston/weston.ini" && return
    [ -n "$(find -L "${XDG_CONFIG_HOME:-$HOME/.config}/niri" -name '*.kdl' ! -name 'sell-*' -exec grep -lE '^[[:space:]]*numlock([[:space:]]+(#)?true)?[[:space:]]*;?[[:space:]]*(//.*)?$' {} + 2>/dev/null)" ]
}
first_look() {
    local background="" name="" face font keys k v f
    for f in "$old_theme"/background.*; do
        [ -f "$f" ] || continue
        v=$(basename -- "$f" | tr '[:upper:]' '[:lower:]')
        if [[ "$v" =~ ^background\.[a-z0-9]{1,5}$ ]]; then background=$f name=$v; fi
    done
    face=$(setting .general.avatar); face=${face:-$HOME/.face}
    font=$(setting .appearance.font)
    keys=$(for k in layout variant options; do v=$(setting ".niri.input.keyboard.$k"); [ -z "$v" ] || echo "$k=$v"; done; if numlock_on; then echo numlock=1; fi)
    bash "$here/login-look.sh" "$cache/login-look" "$config" "$colors" "$background" "$name" "${face/#\~/$HOME}" "$font" "$keys" || return 1
    sudo "$ctl" look "$cache/login-look"
}

case "${1:-}" in
"" | --update | --check) ;;
*) usage; exit 2 ;;
esac
if [ "${1:-}" = --check ] && ! [ -x "$ctl" ]; then
    if on_old_theme; then echo move; fi
    exit 0
fi
[ -x "$ctl" ] || { [ "${1:-}" != "" ] && exit 0; fail "missing $ctl: run scripts/install.sh --groups login"; }
read_status
case "${1:-}" in
--check)
    if [ "$installed" -gt 0 ] && { newer || leftovers; }; then echo stale
    elif on_old_theme; then echo move; fi
    ;;
--update)
    [ "$installed" -gt 0 ] || exit 0
    if leftovers; then sudo "$ctl" tidy || true; fi
    if newer; then install_version; fi
    ;;
*)
    if [ "$on" = 0 ]; then mkdir -p -- "${moving%/*}" && : > "$moving"; fi
    if leftovers; then sudo "$ctl" tidy || true; fi
    if newer; then install_version; fi
    if [ "$look" = 0 ]; then first_look || echo "login-setup: the sign-in screen keeps its standard look" >&2; fi
    if [ "$on" = 0 ]; then sudo "$ctl" on; fi
    rm -f -- "$moving"
    ;;
esac
