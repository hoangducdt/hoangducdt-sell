#!/usr/bin/env bash
set -euo pipefail
umask 022
usage() {
    cat <<'EOF'
The firewall from Settings → Mạng & Bluetooth → Tường lửa (6.157.5; lib/firewall.js, services/Firewall.qml).
  firewall.sh enable | disable          (root, via pkexec) ufw on / off
  firewall.sh add <spec>…               (root) incoming rules allowed:  ufw allow …
  firewall.sh del <spec>…               (root) and taken away again:    ufw delete allow …
    spec: PORT/PROTO/SRC  (PORT 22 or 1714:1764, PROTO tcp|udp|any — a range needs tcp/udp — SRC any or an
          IPv4 / IPv6 address or network) · app:NAME/SRC (an ufw application profile, as the installer's Steam)
Everything is checked before ufw runs once (a bad spec: nothing changed); at most 24 specs. FW_UFW, FW_RULES: tests only
(pkexec drops the environment, so the real call always runs /usr/bin/ufw).
EOF
}

UFW=${FW_UFW:-/usr/bin/ufw}
RULES=${FW_RULES:-/etc/ufw}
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
    keep=$(mktemp -d); trap 'rm -rf -- "$keep"' EXIT
    for f in user.rules user6.rules; do [ ! -e "$RULES/$f" ] || cp -p -- "$RULES/$f" "$keep/$f"; done
    for s in "$@"; do
        parse "$s"
        if [ "$op" = add ]; then w=(allow); else w=(delete allow); fi
        "$UFW" "${w[@]}" "${RULE[@]}" && continue
        undone=1
        for f in user.rules user6.rules; do [ ! -e "$keep/$f" ] || cp -p -- "$keep/$f" "$RULES/$f" || undone=0; done
        "$UFW" reload || undone=0
        [ "$undone" = 1 ] || die "ufw refused: $s — and the earlier rules could not all be put back: check with ufw status"
        die "ufw refused: $s (nothing changed)"
    done
    ;;
*) usage; exit 2 ;;
esac
