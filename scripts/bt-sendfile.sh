#!/bin/sh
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
trap 'end "@fail cancelled" 1' INT TERM HUP
log=$(mktemp "${XDG_RUNTIME_DIR:-/tmp}/sell-btsend.XXXXXX") || end "@fail mktemp" 1

out=$(obex --object-path "$sess" --method org.bluez.obex.ObjectPush1.SendFile "$file" 2>&1) || end "@fail $(first "$out")" 1
tr=$(printf '%s' "$out" | sed -n "s/^(objectpath '\([^']*\)'.*/\1/p")
[ -n "$tr" ] || end "@fail $(first "$out")" 1
gdbus monitor --session --dest org.bluez.obex --object-path "$tr" > "$log" 2>/dev/null &
mpid=$!

prop() { obex --object-path "$tr" --method org.freedesktop.DBus.Properties.Get org.bluez.obex.Transfer1 "$1" 2>/dev/null; }
still=0 sent=""
while [ "$still" -lt 1200 ]; do
    st=$(prop Status) || break
    case "$st" in *complete*) end "@done" 0 ;; *error*) end "@fail rejected" 1 ;; esac
    now=$(prop Transferred) || now=$sent
    if [ "$now" = "$sent" ]; then still=$((still + 1)); else still=0 sent=$now; fi
    sleep 0.5
done
[ "$still" -ge 1200 ] && end "@fail timeout" 1
sleep 0.3
grep -q "'complete'" "$log" && end "@done" 0
end "@fail rejected" 1
