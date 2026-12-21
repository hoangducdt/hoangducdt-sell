#!/usr/bin/env bash
set -euo pipefail
dir="$1"; f="$dir/sell-binds.kdl"
rm -f -- "$dir"/.sell-binds.*.kdl
if [ "${2:-}" = --tidy ]; then [ ! -e "$f" ] || chmod 644 -- "$(realpath "$f")"; exit 0; fi
w="$(mktemp -d)"; trap 'rm -rf "$w"' EXIT
cat > "$w/new.kdl"
niri validate -c "$w/new.kdl" >/dev/null 2>&1 || { echo "sell-binds.kdl: niri validate failed, kept the previous file" >&2; exit 1; }
if [ -e "$f" ]; then chmod 644 -- "$(realpath "$f")"; else install -m 644 /dev/null "$f"; fi
"$(dirname "$0")/niri-cfg-write.sh" "$f" < "$w/new.kdl" >/dev/null
