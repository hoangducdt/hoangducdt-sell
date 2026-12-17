#!/bin/sh
# 6.102.2: send one file to a paired Bluetooth device over OBEX Object Push — through obexd
# (org.bluez.obex on the session bus, started on demand): CreateSession(opp) → SendFile → wait for the
# transfer's Status (the other side has to accept) → RemoveSession.
#   bt-sendfile.sh <MAC> <absolute file>
# Prints one line at the end: "@done", or "@fail <why>" (no-file, no-gdbus, no-obex, rejected, timeout,
# or obexd's own message). Waits at most 10 minutes. (lib/btsend.js builds the call, reads the answer.)
set -u
mac=${1:-} file=${2:-}
case "$mac" in [0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]) ;;
    *) echo "@fail bad-address"; exit 2 ;; esac
case "$file" in /*) ;; *) echo "@fail no-file"; exit 2 ;; esac
[ -f "$file" ] && [ -r "$file" ] || { echo "@fail no-file"; exit 1; }
command -v gdbus >/dev/null 2>&1 || { echo "@fail no-gdbus"; exit 1; }

first() { printf '%s\n' "$1" | sed -n '1{s/^GDBus\.Error:[^ ]* //;p}'; }
obex() { gdbus call --session --dest org.bluez.obex "$@"; }

out=$(obex --object-path /org/bluez/obex --method org.bluez.obex.Client1.CreateSession "$mac" "{'Target': <'opp'>}" 2>&1) || {
    case "$out" in *ServiceUnknown*|*"was not provided"*) echo "@fail no-obex" ;; *) echo "@fail $(first "$out")" ;; esac; exit 1; }
sess=$(printf '%s' "$out" | sed -n "s/^(objectpath '\([^']*\)'.*/\1/p")
[ -n "$sess" ] || { echo "@fail $(first "$out")"; exit 1; }

log="" mpid=""
end() {
    trap - INT TERM HUP
    [ -n "$mpid" ] && kill "$mpid" 2>/dev/null
    obex --object-path /org/bluez/obex --method org.bluez.obex.Client1.RemoveSession "$sess" >/dev/null 2>&1
    [ -n "$log" ] && rm -f "$log"
    echo "$1"
    exit "$2"
}
# stopped half-way (the shell quitting, the send cancelled): nothing left behind — the monitor, the temp
# file, obexd's session (audit 10 R1#9)
trap 'end "@fail cancelled" 1' INT TERM HUP
log=$(mktemp "${XDG_RUNTIME_DIR:-/tmp}/sell-btsend.XXXXXX") || end "@fail mktemp" 1

out=$(obex --object-path "$sess" --method org.bluez.obex.ObjectPush1.SendFile "$file" 2>&1) || end "@fail $(first "$out")" 1
tr=$(printf '%s' "$out" | sed -n "s/^(objectpath '\([^']*\)'.*/\1/p")
[ -n "$tr" ] || end "@fail $(first "$out")" 1
# the transfer disappears once over: its last Status change is caught by the monitor
gdbus monitor --session --dest org.bluez.obex --object-path "$tr" > "$log" 2>/dev/null &
mpid=$!

i=0
while [ "$i" -lt 1200 ]; do
    st=$(obex --object-path "$tr" --method org.freedesktop.DBus.Properties.Get org.bluez.obex.Transfer1 Status 2>/dev/null) || break
    case "$st" in *complete*) end "@done" 0 ;; *error*) end "@fail rejected" 1 ;; esac
    sleep 0.5
    i=$((i + 1))
done
[ "$i" -ge 1200 ] && end "@fail timeout" 1
sleep 0.3
grep -q "'complete'" "$log" && end "@done" 0
end "@fail rejected" 1
