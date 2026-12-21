#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
C="${1:-}"
if [ -z "$C" ]; then eval "$(scripts/dev-nested.sh --env)"; C="$SELL_NESTED/config/hoangducdt/config.json"; fi
gap="${2:-1}" rounds="${3:-3}"
[ -s "$C" ] || { echo "không có $C" >&2; exit 2; }
bak="$(mktemp "${TMPDIR:-/tmp}/config-truncate.XXXXXX")"
cp -- "$C" "$bak"
for r in $(seq "$rounds"); do
    : > "$C"
    sleep "$gap"
    cat -- "$bak" > "$C"
    sleep 2
    if ! cmp -s -- "$C" "$bak"; then
        echo "LỖI vòng $r: shell đã ghi đè config.json ($(wc -c < "$C") byte, trước đó $(wc -c < "$bak")) — khôi phục từ $bak"
        cp -- "$bak" "$C.restore.$$" && mv -f -- "$C.restore.$$" "$C"
        exit 1
    fi
done
echo "OK: config.json còn nguyên sau $rounds vòng"; rm -f -- "$bak"
