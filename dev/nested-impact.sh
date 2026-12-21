#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
pid=${1:-$(pgrep -xf 'qs -c hoangducdt' | head -1)}
rest=${2:-180}; nest=${3:-180}; after=${4:-120}; step=${5:-5}
[ -n "$pid" ] && [ -r "/proc/$pid/stat" ] || { echo "no real qs (give its pid)" >&2; exit 1; }
tck=$(getconf CLK_TCK)
ticks() { awk '{print $14 + $15}' "/proc/$pid/stat"; }
rss() { awk '/^VmRSS/ {printf "%d", $2 / 1024}' "/proc/$pid/status"; }
out=$(mktemp)
sample() {
    local end=$((SECONDS + $2)) a b
    a=$(ticks)
    while [ $SECONDS -lt $end ]; do
        sleep "$step"; b=$(ticks)
        printf '%s\t%s\t%s\t%s\n' "$1" "$SECONDS" "$(awk -v d=$((b - a)) -v t="$tck" -v s="$step" 'BEGIN{printf "%.1f", 100 * d / t / s}')" "$(rss)" | tee -a "$out"
        a=$b
    done
}
"$here/scripts/dev-nested.sh" --stop >/dev/null 2>&1 || true
sample rest "$rest"
"$here/scripts/dev-nested.sh" --wipe >/dev/null 2>&1 || true
setsid -f "$here/scripts/dev-nested.sh" >/dev/null 2>&1
sample nested "$nest"
"$here/scripts/dev-nested.sh" --stop >/dev/null 2>&1 || true
sample after "$after"
echo "--- phase  cpu_mean  cpu_max  rss_min  rss_max"
awk -F'\t' '{n[$1]++; s[$1]+=$3; if ($3>m[$1]) m[$1]=$3; if (!($1 in lo) || $4<lo[$1]) lo[$1]=$4; if ($4>hi[$1]) hi[$1]=$4}
    END {for (p in n) printf "%s\t%.1f\t%.1f\t%d\t%d\n", p, s[p]/n[p], m[p], lo[p], hi[p]}' "$out"
rm -f "$out"
