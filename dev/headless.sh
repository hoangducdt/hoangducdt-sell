#!/usr/bin/env bash
set -uo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
base="${SELL_HEADLESS:-${XDG_RUNTIME_DIR:-/tmp}/hoangducdt-headless}"

case "${1:-}" in
--inside)
    {
        for v in SELL_TRASH_DIR WAYLAND_DISPLAY NIRI_SOCKET DBUS_SESSION_BUS_ADDRESS HOME PATH XDG_RUNTIME_DIR XDG_CONFIG_HOME XDG_DATA_HOME XDG_STATE_HOME XDG_CACHE_HOME DBUS_SYSTEM_BUS_ADDRESS; do
            printf 'export %s=%q\n' "$v" "${!v:-}"
        done
        printf 'export DISPLAY= SELL_REPO=%q SELL_HEADLESS=%q\n' "$repo" "$SELL_HEADLESS"
    } > "$SELL_HEADLESS/env.new"
    mv "$SELL_HEADLESS/env.new" "$SELL_HEADLESS/env"
    exec qs -n -p "$repo/${SELL_HEADLESS_APP:-shell.qml}" > "$SELL_HEADLESS/log" 2>&1
    ;;
start)
    for c in qs niri cage dbus-run-session; do command -v "$c" >/dev/null || { echo "missing $c" >&2; exit 2; }; done
    [ ! -e "$base" ] || { echo "already running (stop it: $0 stop)" >&2; exit 1; }
    mkdir -p "$base"/{bin,home/.config/niri,home/.config/hoangducdt,run}; chmod 700 "$base/run"
    mkdir -p "$base/home/.local/share/dbus-1/services"; printf '[D-BUS Service]\nName=org.kde.kdeconnect\nExec=/bin/false\n' > "$base/home/.local/share/dbus-1/services/org.kde.kdeconnect.service"
    for c in systemctl loginctl systemd-inhibit pkexec sudo ddcutil brightnessctl; do printf '#!/bin/sh\nexit 1\n' > "$base/bin/$c"; chmod +x "$base/bin/$c"; done
    "$repo/dev/vinput-build.sh" "$base/bin" >/dev/null || echo "vinput not built" >&2
    printf '%s\n' "${SELL_HEADLESS_CONFIG:-{\}}" > "$base/home/.config/hoangducdt/config.json"
    {
        printf 'prefer-no-csd\nhotkey-overlay {\n    skip-at-startup\n}\n'
        for f in outputs input layout binds; do printf 'include optional=true "sell-%s.kdl"\n' "$f"; done
        printf 'binds {\n    Mod+T hotkey-overlay-title="Terminal" { spawn "true"; }\n    Mod+Q { close-window; }\n}\n'
        printf 'spawn-at-startup "%s" "--inside"\n' "$repo/dev/headless.sh"
    } > "$base/home/.config/niri/config.kdl"
    env -i PATH="$base/bin:$PATH" HOME="$base/home" USER="${USER:-headless}" LANG=C.UTF-8 SELL_HEADLESS="$base" SELL_HEADLESS_APP="${SELL_HEADLESS_APP:-shell.qml}" SELL_LOGIN_RUN="${SELL_LOGIN_RUN:-}" SELL_LOGIN_MODE="${SELL_LOGIN_MODE:-}" \
        XDG_CONFIG_HOME="$base/home/.config" XDG_DATA_HOME="$base/home/.local/share" XDG_STATE_HOME="$base/home/.local/state" XDG_CACHE_HOME="$base/home/.cache" \
        SELL_TRASH_DIR="$base/home/.local/share/Trash" XDG_RUNTIME_DIR="$base/run" DBUS_SYSTEM_BUS_ADDRESS="unix:path=$base/no-system-bus" LIBGL_ALWAYS_SOFTWARE=1 \
        WLR_BACKENDS=headless WLR_RENDERER=pixman WLR_LIBINPUT_NO_DEVICES=1 \
        setsid dbus-run-session -- cage -- niri > "$base/compositor.log" 2>&1 &
    echo $! > "$base/pid"
    for _ in $(seq 60); do grep -q 'Configuration Loaded\|Failed to load' "$base/log" 2>/dev/null && break; sleep 0.5; done
    grep -q 'Configuration Loaded' "$base/log" 2>/dev/null || { tail -n 20 "$base/log" "$base/compositor.log" >&2; exit 1; }
    echo "eval \"\$($0 env)\""
    ;;
env)
    vars="$(cat "$base/env" 2>/dev/null)"
    if kill -0 "$(cat "$base/pid" 2>/dev/null)" 2>/dev/null; then
        case "$vars" in *"export NIRI_SOCKET=$base/run/"*"SELL_HEADLESS="*) printf '%s\n' "$vars"; exit 0 ;; esac
    fi
    printf 'echo "the separate session is not running: stopped here so nothing reaches the real one" >&2; exit 1\n'
    exit 1
    ;;
close)
    [ -n "${2:-}" ] && [ -f "$base/env" ] || { echo "usage: $0 close <app_id>   (only inside the separate session)" >&2; exit 2; }
    # shellcheck source=/dev/null
    . "$base/env"
    case "$NIRI_SOCKET" in "$base"/run/*) ;; *) echo "not the separate session: nothing closed" >&2; exit 1 ;; esac
    niri msg -j windows | jq -r --arg a "$2" '.[] | select(.app_id == $a) | .id' | while read -r id; do niri msg action close-window --id "$id"; done
    ;;
stop)
    [ -f "$base/pid" ] || { echo "not running" >&2; exit 1; }
    kill -- "-$(cat "$base/pid")" 2>/dev/null
    for e in /proc/[0-9]*/environ; do
        p="${e#/proc/}"; p="${p%/environ}"
        [ "$p" != "$$" ] && grep -qzxF "HOME=$base/home" "$e" 2>/dev/null && kill "$p" 2>/dev/null
    done
    sleep 1
    fusermount3 -uz "$base/run/gvfs" 2>/dev/null
    for _ in $(seq 20); do rm -rf "${base:?}" 2>/dev/null; [ -e "$base" ] || exit 0; sleep 0.25; done
    echo "could not remove $base" >&2
    exit 1
    ;;
*) echo "usage: $0 start | env | close <app_id> | stop   (SELL_HEADLESS_CONFIG='{…}' = the shell's config.json; SELL_HEADLESS=dir to run two at once; SELL_HEADLESS_APP=app-greeter.qml with SELL_LOGIN_RUN=dir of dev/login-fake.py: the sign-in screen)" >&2; exit 2 ;;
esac
