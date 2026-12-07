#!/usr/bin/env bash
# Write the shell's keybinds fragment, ~/.config/niri/sell-binds.kdl (services/NiriConf.qml).
#   niri-binds-write.sh <niri dir>  < fragment
#   niri-binds-write.sh <niri dir> --tidy   (at start: what an older version left — temp files, 0600)
# The fragment is checked alone first (`niri validate`: a bad one would make niri reject the whole
# config), then written through niri-cfg-write.sh (lock, backup, the whole config validated). Temp
# files live outside the niri dir and go on exit; ones left there by older versions are removed.
# Readable like the rest of the config (0644). Exit 1: invalid, the previous file kept.
set -euo pipefail
dir="$1"; f="$dir/sell-binds.kdl"
rm -f -- "$dir"/.sell-binds.*.kdl
if [ "${2:-}" = --tidy ]; then [ ! -e "$f" ] || chmod 644 -- "$(realpath "$f")"; exit 0; fi
w="$(mktemp -d)"; trap 'rm -rf "$w"' EXIT
cat > "$w/new.kdl"
niri validate -c "$w/new.kdl" >/dev/null 2>&1 || { echo "sell-binds.kdl: niri validate failed, kept the previous file" >&2; exit 1; }
if [ -e "$f" ]; then chmod 644 -- "$(realpath "$f")"; else install -m 644 /dev/null "$f"; fi
"$(dirname "$0")/niri-cfg-write.sh" "$f" < "$w/new.kdl" >/dev/null
