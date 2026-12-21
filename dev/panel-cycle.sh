#!/usr/bin/env bash
set -u
N=$1 step=$2; shift 2
pid=$(pgrep -fx 'qs -c hoangducdt' | head -1)
[ -n "$pid" ] || { echo "không thấy shell (qs -c hoangducdt)" >&2; exit 1; }
ipc() { qs -c hoangducdt ipc call "$@" >/dev/null 2>&1; }
snap() {
    local fds=(/proc/"$pid"/fd/*) th=(/proc/"$pid"/task/*)
    awk -v i="$1" -v f="${#fds[@]}" -v t="${#th[@]}" '/^Pss_Anon:/{a=$2} /^Swap:/{s=$2} END{printf "%s\t%.1f\t%.1f\t%s\t%s\n", i, a/1024, s/1024, f, t}' /proc/"$pid"/smaps_rollup
}
ipc "$@"; sleep 1.2; ipc "$@"; sleep 3
printf 'vong\tpss_anon_mb\tswap_mb\tfd\tluong\n'; snap 0
for i in $(seq "$N"); do
    ipc "$@"; sleep 0.9; ipc "$@"; sleep 0.6
    [ $((i % step)) -eq 0 ] && { sleep 2; snap "$i"; }
done
