#!/usr/bin/env bash
set -euo pipefail
umask 022
usage() {
    cat <<'EOF'
The CPU power reading of the Game HUD (6.183; packages/cpu-power).
  cpu-power.sh status    none (no counter in this machine) | missing | old | ok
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
COUNTER="$R/sys/class/powercap/intel-rapl:0/energy_uj"

state() {
    local f src dst have=0 same=1
    [ -e "$COUNTER" ] || { echo none; return; }
    for f in "${FILES[@]}"; do
        IFS=: read -r src dst _ <<< "$f"
        if [ -e "$R$dst" ]; then have=1; fi
        cmp -s -- "$here/$src" "$R$dst" || same=0
    done
    if [ "$have" = 0 ]; then echo missing; elif [ "$same" = 0 ]; then echo old; else echo ok; fi
}

case "${1:-}" in
status) state ;;
list) for f in "${FILES[@]}"; do IFS=: read -r _ dst _ <<< "$f"; echo "$R$dst"; done ;;
install)
    for f in "${FILES[@]}"; do
        IFS=: read -r src dst mode <<< "$f"
        install -Dm"$mode" -- "$here/$src" "$R$dst"
    done
    systemctl daemon-reload
    systemctl stop "$name.service" "$name.socket" 2>/dev/null || true
    systemctl enable --now "$name.socket"
    ;;
remove)
    systemctl disable --now "$name.socket" 2>/dev/null || true
    systemctl stop "$name.service" 2>/dev/null || true
    for f in "${FILES[@]}"; do IFS=: read -r _ dst _ <<< "$f"; rm -f -- "$R$dst"; done
    systemctl daemon-reload
    ;;
-h | --help) usage ;;
*) usage >&2; exit 2 ;;
esac
