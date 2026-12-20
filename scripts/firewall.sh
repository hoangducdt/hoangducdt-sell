#!/usr/bin/env bash
# The firewall from Settings → Mạng & Bluetooth → Tường lửa (6.157.5; lib/firewall.js, services/Firewall.qml).
#   firewall.sh enable | disable          (root, via pkexec) ufw on / off
#   firewall.sh add <spec>…               (root) incoming rules allowed:  ufw allow …
#   firewall.sh del <spec>…               (root) and taken away again:    ufw delete allow …
#     spec: PORT/PROTO/SRC  (PORT 22 or 1714:1764, PROTO tcp|udp|any — a range needs tcp/udp — SRC any or an
#           IPv4 / IPv6 address or network) · app:NAME/SRC (an ufw application profile, as the installer's Steam)
# Everything is checked before ufw runs once (a bad spec: nothing changed); at most 24 specs. FW_UFW: tests only
# (pkexec drops the environment, so the real call always runs /usr/bin/ufw).
set -euo pipefail

UFW=${FW_UFW:-/usr/bin/ufw}
die() { echo "firewall: $*" >&2; exit 1; }

PORT_RE='^[0-9]{1,5}(:[0-9]{1,5})?$'
APP_RE='^[A-Za-z0-9._-]{1,40}$'
V4_RE='^([0-9]{1,3}\.){3}[0-9]{1,3}(/[0-9]{1,2})?$'
V6_RE='^[0-9A-Fa-f:]{2,39}(/[0-9]{1,3})?$'

src_ok() { [ "$1" = any ] || [[ "$1" =~ $V4_RE ]] || { [[ "$1" == *:* ]] && [[ "$1" =~ $V6_RE ]]; }; }
port_ok() {
    [[ "$1" =~ $PORT_RE ]] || return 1
    local a=${1%%:*} b=${1#*:}
    a=$((10#$a)); b=$((10#$b))
    [ "$a" -ge 1 ] && [ "$a" -le 65535 ] && [ "$b" -ge "$a" ] && [ "$b" -le 65535 ]
}
# one spec → the words after "allow", in RULE (an array); fails when the spec is not one of the forms
parse() {
    local s=$1 src
    [[ "$s" != *$'\n'* ]] || return 1
    if [[ "$s" =~ ^app:([^/]*)/(.+)$ ]]; then
        local app=${BASH_REMATCH[1]}
        src=${BASH_REMATCH[2]}
        [[ "$app" =~ $APP_RE ]] && src_ok "$src" || return 1
        RULE=(from "$src" to any app "$app")
    elif [[ "$s" =~ ^([0-9:]+)/(tcp|udp|any)/(.+)$ ]]; then
        local port=${BASH_REMATCH[1]} proto=${BASH_REMATCH[2]}
        src=${BASH_REMATCH[3]}
        port_ok "$port" && src_ok "$src" || return 1
        RULE=(from "$src" to any port "$port")
        if [ "$proto" = any ]; then [[ "$port" != *:* ]] || return 1; else RULE+=(proto "$proto"); fi
    else return 1; fi
}

case "${1:-}" in
enable)  "$UFW" --force enable ;;
disable) "$UFW" disable ;;
add|del)
    op=$1; shift
    [ $# -ge 1 ] && [ $# -le 24 ] || die "1–24 rules"
    for s in "$@"; do parse "$s" || die "bad rule: $s"; done
    # ufw refusing one midway: the ones done so far are undone (audit 11 R1#9: no half-applied list)
    done_=()
    for s in "$@"; do
        parse "$s"
        if [ "$op" = add ]; then ok=0; "$UFW" allow "${RULE[@]}" || ok=$?; else ok=0; "$UFW" delete allow "${RULE[@]}" || ok=$?; fi
        if [ "$ok" != 0 ]; then
            for u in "${done_[@]}"; do
                parse "$u"
                if [ "$op" = add ]; then "$UFW" delete allow "${RULE[@]}" || true; else "$UFW" allow "${RULE[@]}" || true; fi
            done
            die "ufw refused: $s (the rules before it were undone)"
        fi
        done_+=("$s")
    done
    ;;
*) sed -n '2,10p' "$0"; exit 2 ;;
esac
