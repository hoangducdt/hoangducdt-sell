#!/usr/bin/env bash
set -euo pipefail
usage() {
    echo "usage: dev/file-portal-try.sh open|save|folder [start folder]  |  dev/file-portal-try.sh run CMD [ARG…]" >&2
    echo "  a private session bus with xdg-desktop-portal and the Sell chooser (needs WAYLAND_DISPLAY, e.g. inside scripts/dev-nested.sh --env);" >&2
    echo "  asks the portal like an app would and prints the Response signal. SELL_FILES_BINDIR picks sell-files (default ~/.local/bin)." >&2
    exit 2
}
[ $# -ge 1 ] || usage
case "$1" in open|save|folder) ;; run) [ $# -ge 2 ] || usage ;; *) usage ;; esac
repo="$(cd "$(dirname "$0")/.." && pwd)"
bin="${SELL_FILES_BINDIR:-$HOME/.local/bin}/sell-files"
[ -x "$bin" ] || { echo "no $bin: build it with scripts/files-build.sh" >&2; exit 1; }
[ -n "${WAYLAND_DISPLAY:-}" ] || { echo "no WAYLAND_DISPLAY" >&2; exit 1; }
work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT
XDG_DATA_HOME="$work/data" XDG_CONFIG_HOME="$work/cfg" XDG_CONFIG_DIRS="$work/none" XDG_CURRENT_DESKTOP=niri SYSTEMCTL=true SELL_FILES_BINDIR="$(dirname "$bin")" \
    "$repo/scripts/file-portal.sh" on > /dev/null
export SELL_TRY_BASE="$work/data/hoangducdt/portal" SELL_TRY_BIN="$bin" SELL_TRY_APP="$repo/scripts/app.sh" SELL_TRY_HOW="$1" SELL_TRY_DIR="${2:-$HOME}" SELL_TRY_WORK="$work" SELL_TRY_CALL="$repo/dev/file-portal-call.py"
dbus-run-session -- bash -c '
set -euo pipefail
owned() { gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus --method org.freedesktop.DBus.NameHasOwner "$1" 2> /dev/null | grep -q true; }
"$SELL_TRY_BIN" portal --app "$SELL_TRY_APP" --idle 10m &
for _ in $(seq 100); do owned org.freedesktop.impl.portal.desktop.sell && break; sleep 0.1; done
XDG_DATA_DIRS="$SELL_TRY_BASE:/usr/local/share:/usr/share" XDG_CONFIG_HOME="$SELL_TRY_WORK/cfg" XDG_CURRENT_DESKTOP=niri /usr/lib/xdg-desktop-portal -r ${SELL_TRY_VERBOSE:+-v} &
for _ in $(seq 100); do
    owned org.freedesktop.portal.Desktop && break
    sleep 0.1
done
if [ "$SELL_TRY_HOW" = run ]; then shift; "$@"; else python3 -I "$SELL_TRY_CALL" "$SELL_TRY_HOW" "$SELL_TRY_DIR"; fi
' bash "$@"
