#!/usr/bin/env bash
# The wired card's own name (Settings → Network, 6.157.1): a systemd .link file naming a card by its MAC.
#   lan-name.sh set <device> <name>   (root, via pkexec) writes /etc/systemd/network/10-lan.link for the card
#       <device> is now (its MAC read from /sys/class/net); the new name holds from the next start
#   lan-name.sh clear                 (root) removes it: the system's own name again (next start)
# The system installer (hoangducdt-dot, Wired network) writes the same file. A file there that neither
# wrote (not our first line, nor the installer's exact [Match] MACAddress / [Link] Name form) is never
# touched. LAN_LINK / LAN_SYSFS: tests only (pkexec drops the environment, so the real call always uses
# the system paths).
set -euo pipefail

LINK=${LAN_LINK:-/etc/systemd/network/10-lan.link}
SYSFS=${LAN_SYSFS:-/sys/class/net}
MARK="# hoangducdt: the wired card's name (Settings → Network / hoangducdt-dot). Delete to go back to the system's name."
die() { echo "lan-name: $*" >&2; exit 1; }

DEV_RE='^[A-Za-z0-9_.:-]{1,15}$'
NAME_RE='^[A-Za-z0-9_-]{1,15}$'
MAC_RE='^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$'
# the installer's form, exactly (no marker line)
DOT_RE=$'^\\[Match\\]\nMACAddress=([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}\n\n\\[Link\\]\nName=[A-Za-z0-9_-]{1,15}$'

# ours: nothing there yet, or a regular file the shell / the installer wrote
ours() {
    [ -e "$LINK" ] || [ -L "$LINK" ] || return 0
    [ -f "$LINK" ] && ! [ -L "$LINK" ] || return 1
    local text first
    text=$(cat -- "$LINK")
    IFS= read -r first <<< "$text"
    [[ "$first" == "# hoangducdt"* ]] || [[ "$text" =~ $DOT_RE ]]
}

case "${1:-}" in
set)
    dev=${2:-}; name=${3:-}
    [[ "$dev" =~ $DEV_RE ]] && [ "$dev" != . ] && [ "$dev" != .. ] || die "bad device: $dev"
    [[ "$name" =~ $NAME_RE ]] || die "bad name (letters, digits, _ -; at most 15)"
    # the kernel's own names: a card named so may race the kernel naming another one at boot
    [[ "$name" =~ ^(eth|wlan|usb|wwan)[0-9]+$ ]] || [ "$name" = lo ] && die "name reserved by the kernel: $name"
    # a wired card: Ethernet type, a real device (not a bridge / veth), not Wi-Fi
    [ "$(cat -- "$SYSFS/$dev/type" 2>/dev/null)" = 1 ] && [ -e "$SYSFS/$dev/device" ] \
        && ! [ -e "$SYSFS/$dev/wireless" ] && ! [ -e "$SYSFS/$dev/phy80211" ] || die "not a wired card: $dev"
    mac=$(cat -- "$SYSFS/$dev/address" 2>/dev/null) || die "no such card: $dev"
    [[ "$mac" =~ $MAC_RE ]] || die "no MAC address: $dev"
    ours || die "$LINK was not written by the shell or the installer: left as it is"
    mkdir -p -- "$(dirname -- "$LINK")"
    printf '%s\n[Match]\nMACAddress=%s\n\n[Link]\nName=%s\n' "$MARK" "$mac" "$name" > "$LINK.new"
    chmod 644 -- "$LINK.new"
    mv -f -- "$LINK.new" "$LINK"
    ;;
clear)
    [ -e "$LINK" ] || [ -L "$LINK" ] || exit 0
    ours || die "$LINK was not written by the shell or the installer: left as it is"
    rm -f -- "$LINK"
    ;;
*) sed -n '2,9p' "$0"; exit 2 ;;
esac
