#!/bin/sh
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
find "$base" -mindepth 2 -maxdepth 2 -xtype l -delete 2>/dev/null
exit 0
