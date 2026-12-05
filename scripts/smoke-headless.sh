#!/usr/bin/env bash
# smoke-headless.sh [seconds=25] — start the shell in a headless Wayland compositor (cage, wlroots
# headless backend, pixman) with its own config/state/cache/runtime dirs and its own session bus, and
# no system bus (nothing reaches the real session: no Bluetooth agent, no polkit agent), for
# <seconds>. Fails when the configuration does not load or its QML reports type/script errors.
# CI (quickshell-next.yml) runs it against quickshell-git; on a dev machine it checks the installed qs.
# Needs: qs, cage, dbus-run-session. Log: $SMOKE_LOG (default: a temp file, printed on failure).
set -uo pipefail
secs=${1:-25}
[[ "$secs" =~ ^[0-9]+$ ]] || { echo "smoke-headless: seconds?" >&2; exit 2; }
repo="$(cd "$(dirname "$0")/.." && pwd)"
for c in qs cage dbus-run-session; do command -v "$c" >/dev/null || { echo "smoke-headless: missing $c" >&2; exit 2; }; done
t="$(mktemp -d)"; trap 'rm -rf "$t"' EXIT
mkdir -p "$t"/{cfg,data,state,cache,run}; chmod 700 "$t/run"
log="${SMOKE_LOG:-$t/log}"
env -i PATH="$PATH" HOME="$t" LANG=C.UTF-8 \
    XDG_CONFIG_HOME="$t/cfg" XDG_DATA_HOME="$t/data" XDG_STATE_HOME="$t/state" XDG_CACHE_HOME="$t/cache" \
    XDG_RUNTIME_DIR="$t/run" DBUS_SYSTEM_BUS_ADDRESS="unix:path=$t/no-system-bus" \
    WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 \
    timeout "$secs" dbus-run-session -- cage -- qs -n -p "$repo/shell.qml" > "$log" 2>&1
plain="$(sed 's/\x1b\[[0-9;]*m//g' "$log")"
bad="$(grep -E 'Failed to load configuration|is not a type|unavailable|TypeError|ReferenceError|SyntaxError|Cannot assign|Unable to assign|Non-existent attached object|is not defined|is not a function|Cannot read property|Cannot call method' <<< "$plain")"
if ! grep -q 'Configuration Loaded' <<< "$plain" || [ -n "$bad" ]; then
    echo "smoke-headless: FAIL" >&2
    if [ -n "$bad" ]; then echo "$bad" >&2; else tail -n 40 <<< "$plain" >&2; fi
    exit 1
fi
echo "smoke-headless: OK ($(qs --version 2>/dev/null | head -n1))"
