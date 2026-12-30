#!/usr/bin/env bash
set -euo pipefail
umask 022
usage() {
    cat <<'TXT'
Where Docker keeps its data, from Settings → Docker (6.169.1; lib/dockersetup.js).
  docker-dir.sh move <folder>    (root, via pkexec) copies /var/lib/docker and /var/lib/containerd into
      <folder>/docker and <folder>/containerd, then mounts them back at their usual place (two bind .mount
      units + a RequiresMountsFor drop-in: Docker does not start while the drive is missing)
  docker-dir.sh adopt <folder>   (root) the same without a copy: <folder> already holds Docker's data
  docker-dir.sh reset            (root) copies the data back into /var/lib and removes the units
  docker-dir.sh clean            (root) deletes the copy left at the previous place
  docker-dir.sh verify           (root, ExecStartPre of docker / containerd) Docker starts only on the folders
      recorded at move / adopt in /etc/hoangducdt/docker-dir.conf: same inode, on the drive mounted there,
      root's own, no link; a setup from before the record is checked once (root's own) and then recorded
  docker-dir.sh refresh          (root, the installer) rewrites the units of a folder already in use
Docker is stopped meanwhile and started again if it was running; any failure puts everything back.
A restore from a backup gives the folders new inodes: run adopt again.
Progress: /run/hoangducdt/docker-dir. Why Docker was not started: /run/hoangducdt/docker-verify. The previous place, until clean: /var/lib/hoangducdt/docker-old.
Errors: "docker-dir: [code] text" (the codes are translated in lib/dockersetup.js).
hoangducdt-dot writes the same units (its option DOCKER_DIR). DOCKER_DIR_ROOT / DOCKER_DIR_RUN: tests only
(pkexec drops the environment; the first goes before every system path, the second runs instead of systemctl).
TXT
}

ROOT=${DOCKER_DIR_ROOT:-}
RUN=${DOCKER_DIR_RUN:-}
LIB=$ROOT/var/lib
UNITS=$ROOT/etc/systemd/system
STATE=$ROOT/run/hoangducdt/docker-dir
VSTATE=$ROOT/run/hoangducdt/docker-verify
CONF=$ROOT/etc/hoangducdt/docker-dir.conf
SELF=/usr/lib/hoangducdt/docker-dir
OLD=$LIB/hoangducdt/docker-old
MARK=.hoangducdt-docker
HEAD="# hoangducdt: Docker's data folder (Settings → Docker / hoangducdt-dot)."
NAMES=(docker containerd)
KEEP=.hoangducdt-old
NEW=.hoangducdt-new

sc() { if [ -n "$RUN" ]; then "$RUN" "$@"; else systemctl "$@"; fi; }
status() { printf '%s\n' "$*" > "$STATE.tmp" && chmod 644 -- "$STATE.tmp" && mv -f -- "$STATE.tmp" "$STATE"; }
die() {
    local c=$1; shift
    echo "docker-dir: [$c] $*" >&2 || true
    [ -z "${VERIFYING:-}" ] || printf '%s %s\n' "$c" "$*" > "$VSTATE" 2>/dev/null || true
    exit 1
}

current() { sed -n 's/^What=\(.*\)\/docker$/\1/p' "$UNITS/var-lib-docker.mount" 2>/dev/null || true; }
ours() {
    local f
    for f in "$UNITS/var-lib-docker.mount" "$UNITS/var-lib-containerd.mount" "$UNITS/docker.service.d/zz-hoangducdt-data.conf" "$UNITS/containerd.service.d/zz-hoangducdt-data.conf"; do
        [ -e "$f" ] || [ -L "$f" ] || continue
        [ -f "$f" ] && ! [ -L "$f" ] && [ "$(head -n1 -- "$f")" = "$HEAD" ] || return 1
    done
}
write_units() {
    local d=$1 n
    mkdir -p -- "$UNITS"
    for n in "${NAMES[@]}"; do
        printf '%s\n[Unit]\nDescription=Docker data (%s)\nAssertPathExists=%s/%s\n\n[Mount]\nWhat=%s/%s\nWhere=%s/%s\nType=none\nOptions=bind,suid,dev,exec\n' \
            "$HEAD" "$n" "$d" "$MARK" "$d" "$n" "$LIB" "$n" > "$UNITS/var-lib-$n.mount.tmp"
        chmod 644 -- "$UNITS/var-lib-$n.mount.tmp"
        mv -f -- "$UNITS/var-lib-$n.mount.tmp" "$UNITS/var-lib-$n.mount"
    done
    for n in "${NAMES[@]}"; do
        mkdir -p -- "$UNITS/$n.service.d"
        printf '%s\n[Unit]\nRequiresMountsFor=%s %s\n\n[Service]\nExecStartPre=%s verify\n' "$HEAD" "$LIB/docker" "$LIB/containerd" "$SELF" > "$UNITS/$n.service.d/zz-hoangducdt-data.conf"
        chmod 644 -- "$UNITS/$n.service.d/zz-hoangducdt-data.conf"
    done
    sc daemon-reload
}
drop_units() {
    local n
    for n in "${NAMES[@]}"; do
        rm -f -- "${UNITS:?}/var-lib-${n:?}.mount" "${UNITS:?}/${n:?}.service.d/zz-hoangducdt-data.conf"
        rmdir -- "${UNITS:?}/${n:?}.service.d" 2>/dev/null || true
    done
    sc daemon-reload
}
mnt_of() { findmnt -n -o TARGET --target "$1" | tail -n1; }
plain() {
    local d=$1 m n
    [ ! -L "$d" ] && [ "$(realpath -e -- "$d" 2>/dev/null)" = "$d" ] || return 1
    m=$(mnt_of "$d")
    for n in "${NAMES[@]}"; do [ ! -L "$d/$n" ] && [ "$(stat -c %d -- "$d/$n")" = "$(stat -c %d -- "$m")" ] || return 1; done
}
conf_get() { sed -n "s/^$1=//p" "$CONF" | head -n1; }
write_conf() {
    local d=$1 n
    plain "$d" || die layout "$d is a link, or a drive subvolume of its own: pick a plain folder"
    mkdir -p -- "$(dirname -- "$CONF")"
    { printf '%s\ndir=%s\nmnt=%s\n' "$HEAD" "$d" "$(mnt_of "$d")"; for n in "${NAMES[@]}"; do printf '%s=%s\n' "$n" "$(stat -c %i -- "$d/$n")"; done; } > "$CONF.tmp"
    chmod 644 -- "$CONF.tmp"
    mv -f -- "$CONF.tmp" "$CONF"
}
verify() {
    local d m n want u a
    [ -n "$cur" ] || return 0
    if [ ! -e "$CONF" ]; then
        roots "$cur" || die verify "$cur is not root's own: Docker is not started"
        for n in "${NAMES[@]}"; do mountpoint -q -- "$LIB/$n" && [ "$LIB/$n" -ef "$cur/$n" ] || die verify "$LIB/$n is not $cur/$n"; done
        write_conf "$cur"
    fi
    [ -f "$CONF" ] && [ ! -L "$CONF" ] && [ "$(stat -c %u -- "$CONF")" = 0 ] || die verify "$CONF is not root's own file"
    d=$(conf_get dir) m=$(conf_get mnt)
    [ "$d" = "$cur" ] || die verify "the record is for $d, the units mount $cur: run adopt again"
    plain "$d" || die verify "$d is now a link or another drive"
    [ -n "$m" ] && mountpoint -q -- "$m" || die verify "$m is not mounted"
    for n in "${NAMES[@]}"; do
        want="$(stat -c %d -- "$m"):$(conf_get "$n")"
        mountpoint -q -- "$LIB/$n" && [ "$(stat -c %d:%i -- "$LIB/$n")" = "$want" ] && [ "$(stat -c %d:%i -- "$d/$n")" = "$want" ] \
            || die verify "$LIB/$n is not the folder recorded at move / adopt (a restore from a backup needs adopt again)"
        read -r u a < <(stat -c '%u %a' -- "$LIB/$n")
        [ "$u" = 0 ] && (( (8#$a & 8#022) == 0 )) || die verify "$LIB/$n can be changed by others than root"
    done
}
mounts_on() { sc start var-lib-docker.mount var-lib-containerd.mount && mountpoint -q -- "$LIB/docker" && mountpoint -q -- "$LIB/containerd"; }
mounts_off() {
    local n
    for n in "${NAMES[@]}"; do
        if mountpoint -q -- "$LIB/$n"; then sc stop "var-lib-$n.mount" || true; fi
        if mountpoint -q -- "$LIB/$n"; then umount -- "$LIB/$n" || return 1; fi
    done
}

folder_ok() {
    local d=$1
    [[ "$d" == /* ]] && [[ "$d" != *[[:cntrl:]]* ]] && [[ "$d" != *[\"\\%]* ]] && [[ "$d" != *' ' ]] || return 1
    case "$d" in
        /|/home|/mnt|/media|/run/media|/run/media/*) return 1 ;;
        /tmp|/tmp/*) [ -n "$ROOT" ] || return 1 ;;
        /usr|/usr/*|/etc|/etc/*|/bin|/bin/*|/sbin|/sbin/*|/lib|/lib/*|/lib64|/lib64/*|/boot|/boot/*|/efi|/efi/*) return 1 ;;
        /proc|/proc/*|/sys|/sys/*|/dev|/dev/*|/run|/run/*|/var|/var/*|/root|/root/*) return 1 ;;
    esac
    [[ "$d" =~ ^/home/[^/]+$ || "$d" =~ ^/(mnt|media)/[^/]+$ ]] && return 1
    [ "$(near "$d" TARGET)" != "$d" ]
}
near() {
    local p=$1
    while [ ! -d "$p" ]; do p=$(dirname -- "$p"); done
    findmnt -n -o "$2" --target "$p" | tail -n1
}
free_bytes() {
    local p=$1
    while [ ! -d "$p" ]; do p=$(dirname -- "$p"); done
    df -B1 --output=avail -- "$p" | tail -n1 | tr -d ' '
}
fs_ok() { case "$(near "$1" FSTYPE)" in ext4|xfs|btrfs|f2fs|bcachefs) ;; tmpfs) [ -n "$ROOT" ] ;; *) return 1 ;; esac; }
store() { [ -f "$1/$MARK" ] && [ -d "$1/docker" ] && [ -d "$1/containerd" ]; }
roots() {
    local p
    for p in "$1" "$1/$MARK" "$1/docker" "$1/containerd"; do [ ! -L "$p" ] && [ "$(stat -c %u -- "$p")" = 0 ] || return 1; done
}
leftover() {
    local f some=""
    [ "$(stat -c %u -- "$1" 2>/dev/null)" = 0 ] || return 1
    while IFS= read -r f; do case "$f" in "docker$NEW"|"containerd$NEW") some=1 ;; *) return 1 ;; esac; done < <(ls -A -- "$1")
    [ -n "$some" ]
}
hold() {
    mkdir -p -- "$1"
    cd -P -- "$1" || die folder "cannot enter $1"
    here "$1" || die folder "the folder was replaced meanwhile"
    chown root:root .
    chmod 711 .
    for n in "${NAMES[@]}"; do rm -rf --one-file-system -- "./${n:?}${NEW:?}"; done
    [ -z "$(ls -A .)" ] || die full "the folder is not empty: pick an empty or a new one"
}
here() { [ "$(pwd -P)" = "$1" ] && [ ! -L "$1" ] && [ "$1" -ef . ]; }
low() { ionice -c3 nice -n19 "$@"; }

preflight() {
    local n
    ours || die foreign "the units there were not written by the shell or the installer: left as they are"
    ! grep -qsE '"(data-root|graph)"[[:space:]]*:' "$ROOT/etc/docker/daemon.json" || die custom "/etc/docker/daemon.json sets data-root"
    ! grep -qsE '^[[:space:]]*root[[:space:]]*=' "$ROOT/etc/containerd/config.toml" || die custom "/etc/containerd/config.toml sets root"
    [ ! -e "$OLD" ] || die old "the copy at the previous place is still there: delete it first"
    for n in "${NAMES[@]}"; do
        [ ! -L "$LIB/$n" ] || die custom "$LIB/$n is a link"
        [ -n "$cur" ] || ! mountpoint -q -- "$LIB/$n" || die custom "$LIB/$n is already a mount of its own"
        [ -z "$cur" ] || mountpoint -q -- "$LIB/$n" || mounts_on || die missing "the drive holding $cur is not there"
        [ ! -e "$LIB/$n$KEEP" ] || die old "$LIB/$n$KEEP is in the way"
    done
    for n in "$LIB/docker/btrfs/subvolumes" "$LIB/docker/zfs/graph" "$LIB/containerd/io.containerd.snapshotter.v1.btrfs/snapshots" "$LIB/containerd/io.containerd.snapshotter.v1.btrfs/active"; do
        [ -z "$(ls -A -- "$n" 2>/dev/null)" ] || die driver "images are kept as drive snapshots ($n): a copy would not work"
    done
}
services_off() {
    was_service=0 was_socket=0 was_containerd=0
    if sc is-active -q docker.service; then was_service=1; fi
    if sc is-active -q docker.socket; then was_socket=1; fi
    if sc is-active -q containerd.service; then was_containerd=1; fi
    stage=stopped
    sc stop docker.socket docker.service containerd.service || die stop "Docker could not be stopped"
    if findmnt -rn -o TARGET | grep -E "^$LIB/(docker|containerd)/" >&2; then die busy "containers still hold Docker's data"; fi
}
services_on() {
    if [ "$was_containerd" = 1 ]; then sc start containerd.service || return 1; fi
    if [ "$was_socket" = 1 ]; then sc start docker.socket || return 1; fi
    if [ "$was_service" = 1 ]; then sc start docker.service || return 1; fi
}
size_of() { { low du -sxB1 -- "$LIB/docker" "$LIB/containerd" 2>/dev/null || true; } | awk '{ s += $1 } END { printf "%d\n", s }'; }
copy_all() {
    local to=$1 total before now n pid
    total=$(size_of)
    [ "$(free_bytes "$to")" -gt $((total + total / 20 + 104857600)) ] || die space "not enough room: $total bytes to copy"
    before=$(free_bytes "$to")
    status "copy 0 $total"
    for n in "${NAMES[@]}"; do
        rm -rf --one-file-system -- "${to:?}/${n:?}${NEW:?}"
        mkdir -p -- "$LIB/$n" "$to/$n$NEW"
        chmod --reference="$LIB/$n" -- "$to/$n$NEW"
        low cp -a --reflink=auto -- "$LIB/$n/." "$to/$n$NEW/" &
        pid=$!
        while kill -0 "$pid" 2>/dev/null; do
            sleep "${DOCKER_DIR_TICK:-1}"
            now=$((before - $(free_bytes "$to")))
            [ "$now" -ge 0 ] || now=0
            [ "$now" -le "$total" ] || now=$total
            status "copy $now $total"
        done
        wait "$pid" || die copy "the copy failed: $n"
    done
    sync -f "$to"
}
remember() {
    mkdir -p -- "$(dirname -- "$OLD")"
    printf '%s\n' "$1" > "$OLD"
    chmod 644 -- "$OLD"
}

undo_switch() {
    local n
    status "restore"
    sc stop docker.socket docker.service containerd.service
    mounts_off || return 1
    for n in "${NAMES[@]}"; do
        if [ -d "$LIB/$n$KEEP" ]; then
            rmdir -- "${LIB:?}/${n:?}"
            mv -T -- "$LIB/$n$KEEP" "$LIB/$n"
        elif [ "$made" = "$LIB" ] && [ -d "$LIB/$n" ] && [ ! -d "$LIB/$n$NEW" ]; then
            mv -T -- "$LIB/$n" "$LIB/$n$NEW"
        fi
        mkdir -p -- "$LIB/$n"
    done
    if [ -n "$cur" ]; then write_units "$cur"; mounts_on && write_conf "$cur"; else drop_units; rm -f -- "$CONF"; fi
    rm -f -- "${LIB:?}/hoangducdt/docker-old"
}
undo_copy() {
    local n
    [ -n "$made" ] || return 0
    for n in "${NAMES[@]}"; do rm -rf --one-file-system -- "${made:?}/${n:?}${NEW:?}"; done
    [ "$made" != "$LIB" ] || return 0
    rm -rf --one-file-system -- "${made:?}/docker" "${made:?}/containerd"
    rm -f -- "${made:?}/.hoangducdt-docker"
}
undo() {
    local rc=$?
    [ "$stage" != "done" ] || return 0
    trap - EXIT
    set +e
    if [ "$stage" != switched ] || undo_switch; then undo_copy; fi
    [ "$stage" = idle ] || services_on
    status "failed"
    [ "$rc" != 0 ] || rc=1
    exit "$rc"
}

to_folder() {
    local dir=$1 copy=$2 n
    [ "$dir" != "$cur" ] || die same "already there"
    if [ "$copy" = 1 ]; then
        ! store "$dir" || die store "this folder already holds Docker's data"
        [ -z "$(ls -A -- "$dir" 2>/dev/null)" ] || leftover "$dir" || die full "the folder is not empty: pick an empty or a new one"
    else
        store "$dir" || die nostore "no Docker data in this folder"
        roots "$dir" || die owner "the data in this folder is not owned by root"
    fi
    [[ "$dir/" != "$LIB/docker/"* && "$dir/" != "$LIB/containerd/"* ]] || die folder "inside Docker's own folder"
    [ -z "$cur" ] || [[ "$dir/" != "$cur/"* ]] || die folder "inside Docker's own folder"
    if [ "$copy" = 0 ]; then plain "$dir" || die layout "$dir is a link, or a drive subvolume of its own: pick a plain folder"; fi
    preflight
    services_off
    if [ "$copy" = 1 ]; then
        hold "$dir"
        made=.
        copy_all .
        for n in "${NAMES[@]}"; do mv -T -- "./$n$NEW" "./$n"; done
        (set -C; printf 'Docker data kept here by hoangducdt. Do not delete.\n' > "./$MARK") || die copy "the folder cannot be marked"
        sync -f .
        here "$dir" || die folder "the folder was replaced meanwhile"
    fi
    status "switch"
    stage=switched
    mounts_off || die busy "Docker's data is in use"
    remember "${cur:-$LIB}"
    write_units "$dir"
    for n in "${NAMES[@]}"; do
        mkdir -p -- "$LIB/$n"
        if [ -z "$cur" ]; then mv -T -- "$LIB/$n" "$LIB/$n$KEEP"; mkdir -m 710 -- "$LIB/$n"; fi
    done
    mounts_on || die mount "the folder could not be mounted"
    write_conf "$dir"
    services_on || die start "Docker did not start with the new folder"
}
to_default() {
    local n
    [ -n "$cur" ] || die same "already there"
    preflight
    services_off
    made=$LIB
    copy_all "$LIB"
    status "switch"
    stage=switched
    mounts_off || die busy "Docker's data is in use"
    remember "$cur"
    for n in "${NAMES[@]}"; do
        rmdir -- "${LIB:?}/${n:?}" || die busy "$LIB/$n is not empty under the mount"
        mv -T -- "$LIB/$n$NEW" "$LIB/$n"
    done
    drop_units
    rm -f -- "$CONF"
    services_on || die start "Docker did not start with the new folder"
}
below() {
    local n t
    t=$(mktemp -d)
    mount --bind -- "$LIB" "$t" || { rmdir -- "$t"; die busy "cannot look under the mounts"; }
    for n in "${NAMES[@]}"; do
        if mountpoint -q -- "$LIB/$n" && [ -d "$t/$n" ] && ! [ "$t/$n" -ef "$LIB/$n" ]; then low find "$t/$n" -xdev -mindepth 1 -delete || true; fi
    done
    umount -- "$t"
    rmdir -- "$t"
}
clean() {
    local base p
    [ -f "$OLD" ] || return 0
    ours || die foreign "the units there were not written by the shell or the installer: left as they are"
    base=$(head -n1 -- "$OLD")
    if [ "$base" = "$LIB" ]; then
        low rm -rf --one-file-system -- "${LIB:?}/docker.hoangducdt-old" "${LIB:?}/containerd.hoangducdt-old" || true
        for p in "$LIB/docker$KEEP" "$LIB/containerd$KEEP"; do [ ! -e "$p" ] || die busy "could not delete $p"; done
        below
    else
        [[ "$base" == /*/* ]] && [ "$base" != "$cur" ] || die folder "in use: $base"
        [ ! -L "$base" ] && [ "$(realpath -m -- "$base")" = "$base" ] || die folder "a link now: $base"
        if [ "$base" -ef "$cur" ] || [ "$base/docker" -ef "$LIB/docker" ] || [ "$base/containerd" -ef "$LIB/containerd" ]; then die folder "in use: $base"; fi
        if [ -e "$base" ]; then
            [ -f "$base/$MARK" ] || die nostore "not Docker data: $base"
            low rm -rf --one-file-system -- "${base:?}/docker" "${base:?}/containerd" || true
            for p in docker containerd; do [ ! -e "$base/$p" ] || die busy "could not delete $base/$p"; done
            rm -f -- "${base:?}/.hoangducdt-docker"
        fi
    fi
    rm -f -- "${LIB:?}/hoangducdt/docker-old"
}

case "${1:-}" in
move|adopt) [ $# -eq 2 ] || die usage "$1 <folder>" ;;
reset|clean|verify|refresh) [ $# -eq 1 ] || die usage "$1 takes nothing" ;;
*) usage; exit 2 ;;
esac
trap '' PIPE HUP
mkdir -p -- "$(dirname -- "$STATE")"
if [ "$1" = verify ]; then VERIFYING=1 cur=$(current); verify; rm -f -- "$VSTATE"; exit 0; fi
exec 9> "$STATE.lock"
flock -w 3 9 || die running "already at work"
cur=$(current) stage=idle made=""
if [ "$1" = clean ]; then status "clean"; trap 'status "done"' EXIT; clean; exit 0; fi
if [ "$1" = refresh ]; then
    [ -n "$cur" ] || exit 0
    ours || die foreign "the units there were not written by the shell or the installer: left as they are"
    write_units "$cur"
    exit 0
fi
trap undo EXIT
status "check"
case "$1" in
move|adopt)
    dir=$2
    while [[ "$dir" == */ && "$dir" != / ]]; do dir=${dir%/}; done
    [[ "$dir" == /* ]] || die folder "not a full path: $dir"
    dir=$(realpath -m -- "$dir")
    folder_ok "$dir" || die folder "not a safe folder: $dir"
    fs_ok "$dir" || die fs "this drive's format cannot hold Docker's data"
    if [ "$1" = move ]; then to_folder "$dir" 1; else to_folder "$dir" 0; fi ;;
reset) to_default ;;
esac
stage="done"
status "done"
