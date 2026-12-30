#!/usr/bin/env bash
set -uo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
shots="${1:?usage: real-tour.sh <shots folder> [shell log]}"
log="${2:-}"
mkdir -p -- "$shots"
n=0 fails=0
ipc() { timeout 10 qs -c hoangducdt ipc call "$@" 2>&1; }
shot() { n=$((n + 1)); sleep "${TOUR_PAUSE:-0.8}"; grim "$shots/$(printf %03d "$n")-$(printf %s "$1" | tr -c '[:alnum:]' _).png" 2>/dev/null; }
fail() { fails=$((fails + 1)); echo "FAIL $*"; }
panel_is() { [[ "$(ipc shell state)" == *"\"openPanel\":\"$1\""* ]] || fail "$2: not open ($(ipc shell state | head -c 200))"; }
before=0; [ -z "$log" ] || before=$(wc -l < "$log")

for p in dashboard quickactions ai cheatsheet session wallpaper; do
    ipc shell toggle "$p" >/dev/null; shot "panel $p"; panel_is "$p" "panel $p"; ipc shell toggle "$p" >/dev/null
done
for p in main notifs hotspot recordings; do
    ipc shell syspanel "$p" >/dev/null; shot "syspanel $p"; panel_is syspanel "syspanel $p"; ipc shell syspanel "$p" >/dev/null
done
for p in wifi bluetooth audio; do
    ipc shell network "$p" >/dev/null; shot "network $p"; panel_is network "network $p"; ipc shell network "$p" >/dev/null
done
for p in "" ">" "=1+2" "#" "~" ";" ":" "*" "@a" "?a"; do
    ipc launcher open "$p" >/dev/null; shot "launcher $p"; panel_is launcher "launcher '$p'"; ipc launcher toggle >/dev/null
done
while IFS= read -r p; do
    ipc shell settingsPage "$p" >/dev/null; shot "settings $p"
    [[ "$(ipc shell state)" == *'"settingsOpen":true'* ]] || fail "settings $p: not open"
done < <(sed -nE 's/^ *\{ label: "([^"]+)", icon: "[^"]+", comp: \w+ \}.*/\1/p' "$repo/modules/settings/SettingsWindow.qml")
ipc shell settingsSearch "font" >/dev/null; shot "settings search"; ipc shell settings >/dev/null
if [ -n "$log" ]; then
    new=$(tail -n +"$((before + 1))" "$log" | grep -E 'ERROR|TypeError|ReferenceError|is not a type|Cannot read property|Unable to assign' || true)
    [ -z "$new" ] || { fail "the shell log has new errors:"; printf '%s\n' "$new" | head -40; }
fi
echo "steps: $n, failures: $fails, shots: $shots"
[ "$fails" = 0 ]
