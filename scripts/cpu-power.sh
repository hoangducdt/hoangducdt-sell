#!/usr/bin/env bash
set -euo pipefail
umask 022
usage() {
    cat <<'EOF'
The CPU power reading of the Game HUD (6.183; packages/cpu-power).
  cpu-power.sh status    none (no counter in this machine) | missing | old | broken (its socket is not on) | ok
  cpu-power.sh version   names the version this copy installs
  cpu-power.sh list      the files install writes
  cpu-power.sh install   (root) writes them and opens the socket
  cpu-power.sh remove    (root) stops it and deletes them
SELL_SYSROOT: tests only (pkexec and sudo drop the environment).
EOF
}

here="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)/packages/cpu-power"
R="${SELL_SYSROOT:-}"
name=hoangducdt-cpu-power
FILES=("cpu-power.py:/usr/lib/hoangducdt/cpu-power:755"
    "$name.service:/etc/systemd/system/$name.service:644"
    "$name.socket:/etc/systemd/system/$name.socket:644")

counter() {
    local z
    for z in "$R"/sys/class/powercap/intel-rapl:[0-3]; do
        if [ -e "$z/energy_uj" ] && [[ "$(cat "$z/name" 2>/dev/null)" == package-* ]]; then return 0; fi
    done
    return 1
}

state() {
    local f src dst have=0 same=1
    counter || { echo none; return; }
    for f in "${FILES[@]}"; do
        IFS=: read -r src dst _ <<< "$f"
        if [ -e "$R$dst" ]; then have=1; fi
        cmp -s -- "$here/$src" "$R$dst" || same=0
    done
    if [ "$have" = 0 ]; then echo missing; elif [ "$same" = 0 ]; then echo old
    elif systemctl is-enabled --quiet "$name.socket" 2>/dev/null && systemctl is-active --quiet "$name.socket" 2>/dev/null; then echo ok
    else echo broken; fi
}

case "${1:-}" in
status) state ;;
version) for f in "${FILES[@]}"; do cat -- "$here/${f%%:*}"; done | sha256sum | cut -c1-16 ;;
list) for f in "${FILES[@]}"; do IFS=: read -r _ dst _ <<< "$f"; echo "$R$dst"; done ;;
install)
    for f in "${FILES[@]}"; do
        IFS=: read -r src dst mode <<< "$f"
        install -Dm"$mode" -- "$here/$src" "$R$dst"
    done
    systemctl daemon-reload
    systemctl stop "$name.service" "$name.socket" 2>/dev/null || true
    systemctl reset-failed "$name.service" "$name.socket" 2>/dev/null || true
    systemctl enable --now "$name.socket"
    ;;
remove)
    systemctl disable --now "$name.socket" 2>/dev/null || true
    systemctl stop "$name.service" 2>/dev/null || true
    for f in "${FILES[@]}"; do IFS=: read -r _ dst _ <<< "$f"; rm -f -- "$R$dst"; done
    rmdir --ignore-fail-on-non-empty -- "$R/usr/lib/hoangducdt" 2>/dev/null || true
    systemctl daemon-reload
    ;;
-h | --help) usage ;;
*) usage >&2; exit 2 ;;
esac
