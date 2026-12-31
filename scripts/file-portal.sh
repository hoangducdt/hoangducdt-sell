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

conf_for() {
    local d="$1" src="" f
    for f in "$sys/usr/local/share/xdg-desktop-portal/$d-portals.conf" "$sys/usr/share/xdg-desktop-portal/$d-portals.conf"; do
        [ -f "$f" ] && { src="$f"; break; }
    done
    if [ -z "$src" ]; then
        printf '[preferred]\ndefault=*\n%s=sell;*;\n' "$chooser"
        return 0
    fi
    awk -v key="$chooser" '
        /^\[/ { section = $0 }
        section == "[preferred]" && index($0, key "=") == 1 { old = substr($0, length(key) + 2); next }
        section == "[preferred]" && index($0, "default=") == 1 { def = substr($0, 9) }
        { lines[++n] = $0 }
        END {
            pick = old != "" ? old : def != "" ? def : "*;"
            if (old == "" && (";" pick ";") ~ /;gnome;/) { gsub(/(gtk|gnome);?/, "", pick); pick = "gtk;gnome;" pick }
            if (pick !~ /;$/) pick = pick ";"
            added = 0
            for (i = 1; i <= n; i++) {
                print lines[i]
                if (lines[i] == "[preferred]" && !added) { print key "=sell;" pick; added = 1 }
            }
            if (!added) { print "[preferred]"; print key "=sell;" pick }
        }' "$src"
}

write_dropin() {
    mkdir -p "$(dirname "$dropin")"
    # shellcheck disable=SC2016
    printf '[Service]\nExecStart=\nExecStart=/bin/sh -c '\''XDG_DATA_DIRS="$$1:$${XDG_DATA_DIRS:-/usr/local/share:/usr/share}" exec %s'\'' sh %s\n' "$(portal_bin)" "$base" > "$dropin"
}

gtk_only() {
    local d
    [ ! -f "$dropin" ] || [ -f "$service" ] || return 0
    rm -f -- "$service" "$portal_dir/portals/sell.portal"
    mkdir -p "$portal_dir"
    while read -r d; do
        conf_for "$d" | sed "s/^\($chooser=\)sell;/\1gtk;/" > "$portal_dir/$d-portals.conf"
    done < <(desktops)
    write_dropin
    restart
}

restart() {
    "$systemctl_cmd" --user daemon-reload
    "$systemctl_cmd" --user try-restart xdg-desktop-portal.service
}

turn_on() {
    local why d
    why="$(blocked)"
    [ -z "$why" ] || { echo "blocked:$why"; exit 3; }
    mkdir -p "$portal_dir/portals" "$(dirname "$service")"
    printf '[portal]\nDBusName=org.freedesktop.impl.portal.desktop.sell\nInterfaces=%s\n' "$chooser" > "$portal_dir/portals/sell.portal"
    while read -r d; do
        conf_for "$d" > "$portal_dir/$d-portals.conf"
    done < <(desktops)
    printf '[D-BUS Service]\nName=org.freedesktop.impl.portal.desktop.sell\nExec=%s portal --app %s\n' "$bin" "$repo/scripts/app.sh" > "$service"
    write_dropin
    restart
    echo on
}

turn_off() {
    rm -f -- "$dropin" "$service" "$portal_dir/portals/sell.portal" "$portal_dir"/*-portals.conf
    rmdir -- "$portal_dir/portals" "$portal_dir" "$base" "$(dirname "$dropin")" 2> /dev/null || true
    restart
    echo off
}

case "$1" in
    on) rm -f -- "$kept_off"; turn_on ;;
    off) mkdir -p "$(dirname "$kept_off")"; : > "$kept_off"; turn_off
        if ! command -v "${SELL_PORTAL_NAUTILUS:-nautilus}" > /dev/null && [[ "$(blocked)" =~ ^(nobinary)?$ ]]; then gtk_only; fi ;;
    auto)
        if [ -e "$kept_off" ]; then echo off; exit 0; fi
        [ -x "$bin" ] || bash "${SELL_FILES_BUILD:-$repo/scripts/files-build.sh}" > /dev/null 2>&1 || true
        [ "$(blocked)" != nobinary ] || gtk_only
        if installed && [ -z "$(blocked)" ] && grep -qxF "Exec=$bin portal --app $repo/scripts/app.sh" "$service"; then echo on
        else turn_on; fi ;;
    remove) turn_off ;;
    status)
        if installed; then echo on
        else
            why="$(blocked)"
            if [ -n "$why" ]; then echo "blocked:$why"; else echo off; fi
        fi ;;
    *) usage ;;
esac
