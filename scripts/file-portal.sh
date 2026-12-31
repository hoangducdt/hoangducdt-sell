#!/usr/bin/env bash
set -euo pipefail
usage() { echo "usage: scripts/file-portal.sh on|off|auto|remove|status" >&2; exit 2; }
[ $# -eq 1 ] || usage
repo="$(cd "$(dirname "$0")/.." && pwd)"
sys="${SELL_PORTAL_SYSROOT:-}"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
cfg="${XDG_CONFIG_HOME:-$HOME/.config}"
systemctl_cmd="${SYSTEMCTL:-systemctl}"
bin="${SELL_FILES_BINDIR:-$HOME/.local/bin}/sell-files"
base="$data/hoangducdt/portal"
portal_dir="$base/xdg-desktop-portal"
dropin="$cfg/systemd/user/xdg-desktop-portal.service.d/hoangducdt-sell.conf"
service="$data/dbus-1/services/org.freedesktop.impl.portal.desktop.sell.service"
kept_off="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/file-portal.off"
chooser="org.freedesktop.impl.portal.FileChooser"
own=(ScreenCast Screenshot Wallpaper Background Usb Settings)

desktops() {
    local IFS=: d
    for d in ${XDG_CURRENT_DESKTOP:-}; do
        [[ "$d" =~ ^[A-Za-z0-9_-]+$ ]] && printf '%s\n' "${d,,}"
    done
    return 0
}

portal_bin() {
    local b
    for b in "$sys/usr/lib/xdg-desktop-portal" "$sys/usr/libexec/xdg-desktop-portal"; do
        [ -x "$b" ] && { printf '%s\n' "$b"; return 0; }
    done
    return 1
}

blocked() {
    [ -n "$(desktops)" ] || { echo nodesktop; return 0; }
    [[ "$base$bin$cfg$repo" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo path; return 0; }
    local IFS=: d
    for d in "$cfg" ${XDG_CONFIG_DIRS:-/etc/xdg}; do
        compgen -G "$d/xdg-desktop-portal/*portals.conf" > /dev/null && { echo userconf; return 0; }
    done
    compgen -G "$sys/etc/xdg-desktop-portal/*portals.conf" > /dev/null && { echo etcconf; return 0; }
    portal_bin > /dev/null || { echo noportal; return 0; }
    [ -x "$bin" ] || { echo nobinary; return 0; }
    return 0
}

installed() { [ -f "$dropin" ] && [ -f "$service" ] && [ -d "$portal_dir" ]; }

nautilus() { command -v "${SELL_PORTAL_NAUTILUS:-nautilus}" > /dev/null; }

interfaces() {
    local i all="$chooser"
    for i in "${own[@]}"; do all="$all;org.freedesktop.impl.portal.$i"; done
    printf '%s\n' "$all"
}

conf_for() {
    local d="$1" how="$2" src="" f i keys=""
    for f in "$sys/usr/local/share/xdg-desktop-portal/$d-portals.conf" "$sys/usr/share/xdg-desktop-portal/$d-portals.conf"; do
        [ -f "$f" ] && { src="$f"; break; }
    done
    if [ "$how" != gtk ]; then for i in "${own[@]}"; do keys="$keys org.freedesktop.impl.portal.$i"; done; fi
    { if [ -n "$src" ]; then cat "$src"; else printf '[preferred]\ndefault=*\n'; fi; } | awk -v chooser="$chooser" -v how="$how" -v keys="$keys" '
        function rest(key,    pick) {
            pick = key in old ? old[key] : def != "" ? def : "*;"
            if (key == chooser && !(key in old) && (";" pick ";") ~ /;gnome;/) { gsub(/(gtk|gnome);?/, "", pick); pick = "gtk;gnome;" pick }
            return pick ~ /;$/ ? pick : pick ";"
        }
        function add(    i) {
            if (how == "sell") print chooser "=sell;" rest(chooser)
            else if (how == "gtk" || how == "plain") print chooser "=gtk;" rest(chooser)
            for (i = 1; i <= m; i++) print mine[i] "=sell;" rest(mine[i])
        }
        BEGIN { m = split(keys, mine, " "); for (i = 1; i <= m; i++) known[mine[i]] = 1; if (how != "keep") known[chooser] = 1 }
        /^\[/ { section = $0 }
        section == "[preferred]" && (at = index($0, "=")) > 0 {
            key = substr($0, 1, at - 1); value = substr($0, at + 1)
            if (key in known) { old[key] = value; next }
            if (key == "default") def = value
        }
        { lines[++n] = $0 }
        END {
            for (i = 1; i <= n; i++) {
                print lines[i]
                if (lines[i] == "[preferred]" && !added) { add(); added = 1 }
            }
            if (!added) { print "[preferred]"; add() }
        }'
}

write_confs() {
    local d text
    mkdir -p "$portal_dir"
    while read -r d; do
        text="$(conf_for "$d" "$1")"
        [ "$(cat "$portal_dir/$d-portals.conf" 2> /dev/null)" = "$text" ] || { printf '%s\n' "$text" > "$portal_dir/$d-portals.conf"; changed=1; }
    done < <(desktops)
}

put() {
    mkdir -p "$(dirname "$1")"
    [ "$(cat "$1" 2> /dev/null)" = "$2" ] || { printf '%s\n' "$2" > "$1"; changed=1; }
}

write_dropin() {
    # shellcheck disable=SC2016
    put "$dropin" "$(printf '[Service]\nExecStart=\nExecStart=/bin/sh -c '\''XDG_DATA_DIRS="$$1:$${XDG_DATA_DIRS:-/usr/local/share:/usr/share}" exec %s'\'' sh %s' "$(portal_bin)" "$base")"
}

gtk_only() {
    changed=0
    [ ! -f "$service" ] && [ ! -f "$portal_dir/portals/sell.portal" ] || changed=1
    rm -f -- "$service" "$portal_dir/portals/sell.portal"
    write_confs gtk
    write_dropin
    [ "$changed" = 0 ] || restart
}

restart() {
    "$systemctl_cmd" --user daemon-reload
    "$systemctl_cmd" --user try-restart xdg-desktop-portal.service
}

retire_old() {
    local pid exe _
    pid="$(timeout 5 "${BUSCTL:-busctl}" --user call org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus GetConnectionUnixProcessID s org.freedesktop.impl.portal.desktop.sell 2> /dev/null)" || return 0
    pid="${pid#u }"
    [[ "$pid" =~ ^[0-9]+$ ]] || return 0
    exe="$(readlink "/proc/$pid/exe")" || return 0
    [ "$exe" = "$bin (deleted)" ] || return 0
    changed=1
    kill "$pid" 2> /dev/null || true
    for _ in $(seq 40); do [ -e "/proc/$pid/exe" ] || return 0; sleep 0.05; done
    [ "$(readlink "/proc/$pid/exe")" != "$exe" ] || kill -KILL "$pid" 2> /dev/null || true
    for _ in $(seq 40); do [ -e "/proc/$pid/exe" ] || return 0; sleep 0.05; done
    [ "$(readlink "/proc/$pid/exe")" != "$exe" ]
}

turn_on() {
    local why
    why="$(blocked)"
    [ -z "$why" ] || { echo "blocked:$why"; exit 3; }
    changed=0
    retire_old || { echo "blocked:stuck"; exit 3; }
    put "$portal_dir/portals/sell.portal" "$(printf '[portal]\nDBusName=org.freedesktop.impl.portal.desktop.sell\nInterfaces=%s' "$(interfaces)")"
    write_confs "$1"
    put "$service" "$(printf '[D-BUS Service]\nName=org.freedesktop.impl.portal.desktop.sell\nExec=%s portal --app %s' "$bin" "$repo/scripts/app.sh")"
    write_dropin
    [ "$changed" = 0 ] || restart
}

chooser_off() {
    case "$(blocked)" in
        "") if nautilus; then turn_on keep; else turn_on plain; fi ;;
        nobinary) if nautilus; then turn_off > /dev/null; else gtk_only; fi ;;
        *) turn_off > /dev/null ;;
    esac
    echo off
}

turn_off() {
    rm -f -- "$dropin" "$service" "$portal_dir/portals/sell.portal" "$portal_dir"/*-portals.conf
    rmdir -- "$portal_dir/portals" "$portal_dir" "$base" "$(dirname "$dropin")" 2> /dev/null || true
    restart
    echo off
}

case "$1" in
    on) rm -f -- "$kept_off"; turn_on sell; echo on ;;
    off) mkdir -p "$(dirname "$kept_off")"; : > "$kept_off"; chooser_off ;;
    auto)
        [ -x "$bin" ] || bash "${SELL_FILES_BUILD:-$repo/scripts/files-build.sh}" > /dev/null 2>&1 || true
        if [ -e "$kept_off" ]; then chooser_off; exit 0; fi
        [ "$(blocked)" != nobinary ] || gtk_only
        turn_on sell; echo on ;;
    remove) turn_off ;;
    status)
        why="$(blocked)"
        if [ -n "$why" ] && { [ "$why" != nobinary ] || [ ! -e "$kept_off" ]; }; then echo "blocked:$why"
        elif installed && [ ! -e "$kept_off" ]; then echo on
        else echo off; fi ;;
    *) usage ;;
esac
