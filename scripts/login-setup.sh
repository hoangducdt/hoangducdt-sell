#!/usr/bin/env bash
set -euo pipefail
usage() {
    cat <<'EOF'
Makes Sell's login manager the sign-in screen of this computer, step by step; a step that fails stops
here and the sign-in screen used until now stays.
  login-setup.sh            build, install, look (when there is none yet), turn on from the next start
  login-setup.sh --update   the newer version that came with the shell, only where it is installed already
  login-setup.sh --check    stale = --update has something to do
SELL_SYSROOT, SELL_LOGIN_BUILD: tests only.
EOF
}

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
sys=${SELL_SYSROOT:-}
[ -z "$sys" ] || export SELL_LOGIN_ROOT="$sys"
ctl=$sys/usr/lib/hoangducdt/login-ctl
cache=${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt
config=${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt/config.json
colors=${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/colors.json
old_theme=$sys/usr/share/sddm/themes/hoangducdt
want=$(head -n1 -- "$here/../login/VERSION")
fail() { echo "login-setup: $*" >&2; exit 1; }

installed=0 broken=0 on=0 look=0 running=0
read_status() {
    local k v
    while IFS='=' read -r k v; do
        [[ "$v" =~ ^[0-9]{1,9}$ ]] || continue
        case $k in version) installed=$v ;; broken) broken=$v ;; on) on=$v ;; look) look=$v ;; running) running=$v ;; esac
    done < <("$ctl" status 2>/dev/null)
}
setting() { jq -r "$1 // empty | strings" "$config" 2>/dev/null | head -n1 || true; }
newer() { [ "$installed" -lt "$want" ] && [ "$broken" != "$want" ]; }
leftovers() { [ "$on$running" = 11 ] && { [ -e "$sys/etc/sddm.conf.d/hoangducdt.conf" ] || [ -d "$old_theme" ]; }; }

install_version() {
    local out
    out=$(bash "${SELL_LOGIN_BUILD:-$here/login-build.sh}" "$cache/login-stage" </dev/null 2>&1) || fail "${out##*$'\n'}"
    sudo "$ctl" install "$cache/login-stage"
    rm -rf -- "$cache/login-stage"
}
first_look() {
    local background="" name="" face font keys k v f
    for f in "$old_theme"/background.*; do
        [ -f "$f" ] || continue
        name=$(basename -- "$f" | tr 'A-Z' 'a-z')
        [[ "$name" =~ ^background\.[a-z0-9]{1,5}$ ]] && background=$f || name=""
    done
    face=$(setting .general.avatar); face=${face:-$HOME/.face}
    font=$(setting .appearance.font)
    keys=$(for k in layout variant options; do v=$(setting ".niri.input.keyboard.$k"); [ -z "$v" ] || echo "$k=$v"; done)
    bash "$here/login-look.sh" "$cache/login-look" "$config" "$colors" "$background" "$name" "${face/#\~/$HOME}" "$font" "$keys" || return 1
    sudo "$ctl" look "$cache/login-look"
}

case "${1:-}" in
"" | --update | --check) ;;
*) usage; exit 2 ;;
esac
[ -x "$ctl" ] || { [ "${1:-}" != "" ] && exit 0; fail "missing $ctl: run scripts/install.sh --groups login"; }
read_status
case "${1:-}" in
--check)
    if [ "$installed" -gt 0 ] && { newer || leftovers; }; then echo stale; fi
    ;;
--update)
    [ "$installed" -gt 0 ] || exit 0
    if leftovers; then sudo "$ctl" tidy || true; fi
    if newer; then install_version; fi
    ;;
*)
    if leftovers; then sudo "$ctl" tidy || true; fi
    if newer; then install_version; fi
    if [ "$look" = 0 ]; then first_look || echo "login-setup: the sign-in screen keeps its standard look" >&2; fi
    if [ "$on" = 0 ]; then sudo "$ctl" on; fi
    ;;
esac
