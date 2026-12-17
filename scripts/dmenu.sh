#!/bin/sh
# dmenu mode (6.12): pick one line of stdin in the shell's launcher, print it.
#   printf 'a\nb\n' | scripts/dmenu.sh [-p "Prompt"]
# Exit 1 when nothing was picked (Esc) or the shell did not answer (in SELL_DMENU_TIMEOUT s, 600). The list and a FIFO go in a
# private folder of the runtime dir (the one the shell uses: lib/dmenu.js validDir); the shell writes
# the choice into the FIFO. SELL_QS: the qs target (default "-c hoangducdt"; nested: "-p <repo>/shell.qml").
prompt=""
while [ $# -gt 0 ]; do
    case "$1" in
        -p) prompt="${2:-}"; shift 2 ;;
        -i|-b|-f) shift ;;                       # dmenu flags with no meaning here
        -l|-fn|-nb|-nf|-sb|-sf|-m|-w) shift 2 ;;
        *) shift ;;
    esac
done
run="${XDG_RUNTIME_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt/run}"
[ -d "$run" ] || { mkdir -p "${run%/*}" && mkdir -m 700 "$run"; } || exit 1
dir="$(mktemp -d "$run/sell-dmenu.XXXXXXXX")" || exit 1
trap 'rm -rf "$dir"' EXIT HUP INT TERM
cat > "$dir/in"
mkfifo "$dir/out" || exit 1
# shellcheck disable=SC2086 # SELL_QS holds several words on purpose
qs ${SELL_QS:--c hoangducdt} ipc call launcher dmenu "$dir" "$prompt" > /dev/null 2>&1 || exit 1
# (waited for at most SELL_DMENU_TIMEOUT seconds, 10 minutes by default: a shell that went away —
# reloaded, crashed — never answers; one that reloads answers "" itself — audit 10 R1#10)
choice="$(timeout "${SELL_DMENU_TIMEOUT:-600}" sh -c 'IFS= read -r c < "$1/out" && printf "%s" "$c"' sh "$dir")" || exit 1
[ -n "$choice" ] || exit 1
printf '%s\n' "$choice"
