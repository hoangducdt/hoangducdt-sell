#!/usr/bin/env bash
# Data drives mounted at every start, from Settings → Ngày giờ & khởi động → Ổ đĩa (6.157.8; lib/fstab.js).
#   drives.sh add <uuid> <mount point>   (root, via pkexec) appends to /etc/fstab, in hoangducdt-dot's form:
#       UUID=<uuid> <mount point> auto nosuid,nodev,nofail,x-gvfs-show,x-systemd.device-timeout=10s 0 0
#       (checked first: the drive exists, not in fstab yet, the folder free, /mnt/<name> or /media/<name>, and
#       findmnt --verify on a copy), backs fstab up, makes the folder and mounts it (an empty drive the user
#       cannot write: its top folder given to the person who asked)
#   drives.sh remove <mount point>       (root) unmounts it, then takes that line out — only a line of the
#       form above; the system's own lines (/, /home, /boot…) are never touched
# fstab backed up to /etc/fstab.hoangducdt-backup before each change. DRIVES_FSTAB / DRIVES_BYUUID /
# DRIVES_RUN: tests only (pkexec drops the environment; DRIVES_RUN runs instead of mount, systemctl…).
set -euo pipefail

FSTAB=${DRIVES_FSTAB:-/etc/fstab}
BYUUID=${DRIVES_BYUUID:-/dev/disk/by-uuid}
RUN=${DRIVES_RUN:-}
OPTS="nosuid,nodev,nofail,x-gvfs-show,x-systemd.device-timeout=10s"
UUID_RE='^[A-Fa-f0-9-]{4,64}$'
MOUNT_RE='^/(mnt|media)/[A-Za-z0-9._-]{1,64}$'
die() { echo "drives: $*" >&2; exit 1; }
sys() { if [ -n "$RUN" ]; then "$RUN" "$@"; else "$@"; fi; }

mount_ok() { [[ "$1" =~ $MOUNT_RE ]] && [[ "$1" != */. && "$1" != */.. ]]; }
# a line of ours for this mount point (the exact form), its number in the file
our_line() {
    awk -v mp="$1" -v o="$OPTS" '$1 ~ /^UUID=[A-Fa-f0-9-]+$/ && $2 == mp && $3 == "auto" && $4 == o && $5 == "0" && $6 == "0" && NF == 6 { print NR }' "$FSTAB"
}
# the new fstab, written beside it and moved in (the old one backed up first)
replace() {
    cp -p -- "$FSTAB" "$FSTAB.hoangducdt-backup"
    chmod 644 -- "$1"
    mv -f -- "$1" "$FSTAB"
    sys systemctl daemon-reload || true
}

case "${1:-}" in
add)
    uuid=${2:-}; mp=${3:-}
    [ $# -eq 3 ] || die "add <uuid> <mount point>"
    [[ "$uuid" =~ $UUID_RE ]] || die "bad UUID: $uuid"
    mount_ok "$mp" || die "mount point must be /mnt/<name> or /media/<name>: $mp"
    [ -e "$BYUUID/$uuid" ] || die "no drive with UUID $uuid"
    if awk -v u="UUID=$uuid" '$1 == u { f = 1 } END { exit !f }' "$FSTAB"; then die "already in fstab: $uuid"; fi
    if awk -v mp="$mp" '$1 !~ /^#/ && $2 == mp { f = 1 } END { exit !f }' "$FSTAB"; then die "mount point in use: $mp"; fi
    # the folder free (audit 11 R1#9): not mounted already, nothing in it (mounting over files hides them)
    if sys mountpoint -q -- "$mp"; then die "something is already mounted at $mp"; fi
    [ -z "$(sys find "$mp" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null)" ] || die "$mp is not empty: pick an empty or new folder"
    new=$(mktemp "$FSTAB.XXXXXX")
    trap 'rm -f -- "$new"' EXIT
    { cat -- "$FSTAB"; [ -z "$(tail -c1 -- "$FSTAB")" ] || echo; printf 'UUID=%s %s auto %s 0 0\n' "$uuid" "$mp" "$OPTS"; } > "$new"
    # a parse error there would break the boot: checked on the copy first
    pe=$({ findmnt --verify --tab-file "$new" 2>&1 || true; } | sed -n 's/^\([0-9][0-9]*\) parse errors.*/\1/p')
    [ "${pe:-0}" = 0 ] || die "fstab would not parse (findmnt --verify): nothing changed"
    replace "$new"
    sys mkdir -p -- "$mp"
    sys mount -- "$mp" || { echo "drives: not mounted now (it is tried again at each start)" >&2; exit 0; }
    # an empty drive (lost+found at most) only root can write: its top folder given to the person who asked
    uid=${PKEXEC_UID:-} empty=1
    for e in "$mp"/* "$mp"/.[!.]*; do [ -e "$e" ] && [ "${e##*/}" != lost+found ] && empty=""; done
    if [[ "$uid" =~ ^[0-9]+$ ]] && [ "$uid" -ge 1000 ] && [ -n "$empty" ]; then
        sys chown "$uid:" -- "$mp" || true
    fi
    ;;
remove)
    mp=${2:-}
    [ $# -eq 2 ] || die "remove <mount point>"
    mount_ok "$mp" || die "bad mount point: $mp"
    n=$(our_line "$mp")
    [ -n "$n" ] && [ "$(wc -l <<< "$n")" = 1 ] || die "$mp: not a data drive added by the shell or the installer"
    if sys mountpoint -q -- "$mp"; then sys umount -- "$mp" || die "$mp is in use: close what uses it, then try again"; fi
    new=$(mktemp "$FSTAB.XXXXXX")
    trap 'rm -f -- "$new"' EXIT
    awk -v n="$n" 'NR != n' "$FSTAB" > "$new"
    replace "$new"
    sys rmdir -- "$mp" 2>/dev/null || true
    ;;
*) sed -n '2,13p' "$0"; exit 2 ;;
esac
