#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
eval "$(scripts/dev-nested.sh --env)"
C="$SELL_NESTED/config/hoangducdt/config.json"
Q() { qs ipc -p "$SELL_REPO/shell.qml" call config "$@"; }
lost=0 n=0
for _ in $(seq "${ROUNDS:-3}"); do
    for d in ${DELAYS:-0.25 0.29 0.30 0.35}; do
        a=$((RANDOM % 900 + 100)) b=$((RANDOM % 900 + 100))
        Q set usage.keepDays "$a" >/dev/null; sleep "$d"; Q set updates.intervalHours "$b" >/dev/null; sleep 1.2
        fa=$(jq '.usage.keepDays' "$C") fb=$(jq '.updates.intervalHours' "$C") mb=$(Q get updates.intervalHours)
        n=$((n + 1)) ok=ok
        [ "$fa" = "$a" ] && [ "$fb" = "$b" ] && [ "$mb" = "$b" ] || { ok=LOST; lost=$((lost + 1)); }
        echo "delay=$d a=$a b=$b → file a=$fa b=$fb, memory b=$mb $ok"
    done
done
echo "lost $lost / $n"
[ "$lost" = 0 ]
