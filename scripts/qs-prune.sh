#!/bin/sh
# Remove what dead Quickshell instances left in $XDG_RUNTIME_DIR/quickshell (logs, sockets: every
# reload / crash / restart leaves a by-id folder — 21 folders, 25 MB in a day of use; audit 3 R5#5).
#   qs-prune.sh [<quickshell runtime dir>]
# An instance is alive while a by-pid link points to it and that pid runs qs / quickshell; folders
# younger than a minute are left alone (an instance starting has no by-pid link yet).
base="${1:-${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/quickshell}"
[ -d "$base/by-id" ] || exit 0
live=" "
for l in "$base"/by-pid/*; do
    [ -L "$l" ] || continue
    pid="${l##*/}"
    case "$(cat "/proc/$pid/comm" 2>/dev/null)" in qs|quickshell|.quickshell-wra*) live="$live$(readlink "$l") " ;; esac
done
find "$base/by-id" -mindepth 1 -maxdepth 1 -type d -mmin +1 | while IFS= read -r d; do
    case "$live" in *" $d "*) ;; *) rm -rf -- "$d" ;; esac
done
# links left pointing nowhere
find "$base" -mindepth 2 -maxdepth 2 -xtype l -delete 2>/dev/null
exit 0
