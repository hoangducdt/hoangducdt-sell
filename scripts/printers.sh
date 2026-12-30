#!/usr/bin/env bash
set -euo pipefail
umask 022
export LC_ALL=C.UTF-8
usage() {
    cat <<'EOF'
Print queues, from Settings → Hệ thống → Máy in (6.180; lib/printers.js).
  printers.sh add <queue> <uri> <title>   (root, via pkexec) a new driverless queue (IPP Everywhere); one that
      could not be set up is taken away again (only when its address is ours), one that exists already is left alone.
      CUPS 2.4.21 keeps a thread busy for ever after a printer that never finished answering, so it is restarted then
  printers.sh title <queue> <title>       (root) the name people see
  printers.sh remove <queue>              (root)
PRINTERS_BIN: tests only (pkexec drops the environment).
EOF
}

BIN=${PRINTERS_BIN:-/usr/bin}
die() { echo "printers: $*" >&2; exit 1; }
queue() { [[ "$1" =~ ^[A-Za-z0-9_.@][A-Za-z0-9_.@-]{0,126}$ ]] || die "bad queue name"; }
title() { [ "${#1}" -ge 1 ] && [ "${#1}" -le 120 ] && ! [[ "$1" =~ [[:cntrl:]] ]] || die "bad title"; }
running() { [ "$("$BIN/lpstat" -r 2>/dev/null)" = "scheduler is running" ] || die "the print server (CUPS) is not running"; }
address() {
    local all
    running
    if ! all=$("$BIN/lpstat" -v 2>&1 </dev/null); then
        [ "$all" = "lpstat: No destinations added." ] || { running; die "the list of printers could not be read: $all"; }
        all=""
    fi
    running
    awk -v n="$1" 'BEGIN { p = tolower("device for " n ": ") } index(tolower($0), p) == 1 { print substr($0, length(p) + 1) }' <<< "$all"
}
there() { local uri; uri=$(address "$1") || exit 1; [ -n "$uri" ]; }
drop() {
    local i
    for i in 1 2 3 4 5; do
        "$BIN/lpadmin" -x "$1" >/dev/null 2>&1 </dev/null || true
        there "$1" || return 0
        [ "$i" = 5 ] || sleep "${PRINTERS_PAUSE:-0.5}"
    done
    return 1
}
alone() { exec 9<"${BASH_SOURCE[0]}"; flock -w 170 9 || die "another printer is being added"; }

case "${1:-}" in
add)
    [ $# -eq 4 ] || die "add <queue> <uri> <title>"
    queue "$2"
    [ "${#3}" -le 1000 ] && [[ "$3" =~ ^ipps?://(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9._-]+)(:[0-9]{1,5})?/[][A-Za-z0-9._~%/:?=\&+-]*$ ]] || die "bad address"
    title "$4"
    alone
    ! there "$2" || die "there is a printer called $2 already"
    result=0
    why=$(timeout "${PRINTERS_WAIT:-150}" "$BIN/lpadmin" -p "$2" -v "$3" -m everywhere -D "$4" -o printer-is-shared=false -E 2>&1 </dev/null) || result=$?
    if [ "$result" != 0 ]; then
        [ "$(address "$2" 2>/dev/null)" != "$3" ] || drop "$2" || why="${why:-the printer did not answer}; the queue $2 is still there"
        [ "$result" != 124 ] || "$BIN/systemctl" try-restart cups.service </dev/null >/dev/null 2>&1 || true
        die "${why:-the printer did not answer}"
    fi
    ;;
title)
    [ $# -eq 3 ] || die "title <queue> <title>"
    queue "$2"
    title "$3"
    alone
    there "$2" || die "no printer called $2"
    "$BIN/lpadmin" -p "$2" -D "$3" </dev/null
    ;;
remove)
    [ $# -eq 2 ] || die "remove <queue>"
    queue "$2"
    alone
    there "$2" || die "no printer called $2"
    drop "$2" || die "the printer $2 is still there after asking CUPS to remove it"
    ;;
*) usage; exit 2 ;;
esac
