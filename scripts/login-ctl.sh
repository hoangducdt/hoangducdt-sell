#!/usr/bin/env bash
set -euo pipefail
umask 022
PATH=/usr/bin
usage() {
    cat <<'EOF'
Sell's login manager on this computer (login/, docs/6.172-greeter.md).
  login-ctl.sh install <stage>        (root, via pkexec) a version built by scripts/login-build.sh; the one that
      signed somebody in before stays as the previous version. Turns nothing on.
  login-ctl.sh look <stage>           (root) colours, layout and background of the sign-in screen
  login-ctl.sh on | off               (root) from the next start of the computer; off gives back the one used before
  login-ctl.sh autologin <session>    (root) the person who asked (PKEXEC_UID) is signed in at start; "" turns it off
  login-ctl.sh previous               (root) back to the previous version
  login-ctl.sh failed                 (root, from sell-login-rescue.service) counts; two in a row bring the previous version back
  login-ctl.sh tidy [now]             (root, from sell-login-tidy.service) once a session has lasted after a sign-in here:
      the SDDM this screen replaced leaves the computer (packages, settings, account), unless another package needs it;
      now: only the theme and settings earlier versions of the shell wrote, without waiting (uninstalling the shell)
  login-ctl.sh remove                 (root) everything, once it is off and not running
  login-ctl.sh status                 what is installed, as key=value
SELL_LOGIN_ROOT, SELL_LOGIN_MAX_BYTES: tests only (pkexec and systemd drop them).
EOF
}

R=${SELL_LOGIN_ROOT:-}
LIB=$R/usr/lib/hoangducdt
LOOK=$R/var/lib/sell-login-look
KEEP=$R/var/lib/sell-login-ctl
CONF=$R/etc/sell-login.conf
GONE=$R/var/lib/sell-login-gone
SDDM_AUTO=$R/etc/sddm.conf.d/zz-hoangducdt-autologin.conf
UNITS=(sell-login.service sell-login-pam.socket sell-login-autologin.service)
FILES=(sell-login sell-login-pam sell-login-rescue sell-greeter sell-safe safe.kdl greeter/app-greeter.qml greeter/greeter.kdl sessions/sell-safe.desktop
    VERSION OLDEST system/sysusers.conf system/polkit/50-sell-login.rules system/pam.d/sell-login system/units/sell-login.service)
SYS_PAM=(sell-login sell-login-autologin sell-login-greeter)
SYS_UNITS=(sell-greeter.service sell-login-autologin.service sell-login-pam@.service sell-login-pam.socket sell-login-rescue.service sell-login.service sell-login-tidy.path sell-login-tidy.service)
MAX_KIB=524288
MAX_BYTES=${SELL_LOGIN_MAX_BYTES:-$((MAX_KIB * 1024))}
die() { echo "login-ctl: $*" >&2; exit 1; }
sys() {
    if [ -z "$R" ]; then systemctl "$@"; return; fi
    echo "$*" >> "$R/calls"
    ! grep -qxF -- "$*" "$R/fails" 2>/dev/null
}
number() { local n; n=$(head -c 12 -- "$1" 2>/dev/null) || n=""; [[ "$n" =~ ^[0-9]{1,9}$ ]] && echo "$((10#$n))" || echo 0; }
content() { local c; c=$(head -c 64 -- "$1" 2>/dev/null) || c=""; if [[ "$c" =~ ^[0-9a-f]{64}$ ]]; then echo "$c"; fi; }
good_version() {
    local f
    for f in "${FILES[@]}"; do [ -f "$1/$f" ] && [ -s "$1/$f" ] || { echo "$f"; return 1; }; done
    only_known "$1/system/pam.d" "${SYS_PAM[@]}" && only_known "$1/system/units" "${SYS_UNITS[@]}"
}
only_known() {
    local dir=$1 f n ok; shift
    for f in "$dir"/* "$dir"/.[!.]*; do
        [ -e "$f" ] || [ -L "$f" ] || continue
        ok=""; for n in "$@"; do [ "${f##*/}" = "$n" ] && ok=1; done
        [ -n "$ok" ] && [ -f "$f" ] && ! [ -L "$f" ] || { echo "unexpected ${dir##*/}/${f##*/}"; return 1; }
    done
}
is_on() { [ "$(front_manager)" = sell-login.service ]; }

front_manager() { readlink -- "$R/etc/systemd/system/display-manager.service" 2>/dev/null | sed 's|.*/||' || true; }
is_manager() { [[ "$1" =~ ^[A-Za-z0-9@._-]+\.service$ ]] && [ "$1" != sell-login.service ] && { [ -f "$R/etc/systemd/system/$1" ] || [ -f "$R/usr/lib/systemd/system/$1" ]; }; }
default_target() { if [ -n "$R" ]; then cat -- "$R/default-target" 2>/dev/null || echo graphical.target; else systemctl get-default; fi; }
written_by_sell() {
    local first=""
    [ -f "$1" ] && ! [ -L "$1" ] || return 1
    IFS= read -r first < "$1" || true
    [[ "$first" == "# Written by Hoàng Đức Sell"* || "$first" == "# hoangducdt: automatic login"* ]]
}
carry_autologin() {
    local user session
    [ ! -e "$CONF" ] && written_by_sell "$SDDM_AUTO" || return 0
    user=$(sed -n 's/^User=//p' "$SDDM_AUTO" | head -n1)
    session=$(sed -n 's/^Session=//p' "$SDDM_AUTO" | head -n1); session=${session%.desktop}
    if [[ "$user" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] && [ "$(id -u -- "$user" 2>/dev/null || echo 0)" -ge 1000 ] && good_session "$session"; then
        write_autologin "$user" "$session"
    else
        echo "login-ctl: the automatic sign-in of SDDM was not carried over (session: $session)" >&2
    fi
}
good_session() { [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$ ]] && { [ -f "$R/usr/share/wayland-sessions/$1.desktop" ] || [ -f "$LIB/login/sessions/$1.desktop" ]; }; }
write_autologin() {
    printf 'AutoLoginUser=%s\nAutoLoginSession=%s\n' "$1" "$2" > "$CONF.new" && chmod 644 -- "$CONF.new" && mv -fT -- "$CONF.new" "$CONF"
}
tidy_sddm() {
    local f
    for f in "$R/etc/sddm.conf.d/hoangducdt.conf" "$SDDM_AUTO" "$R/etc/xdg/weston/weston.ini"; do
        if written_by_sell "$f"; then rm -f -- "$f"; fi
    done
    if [ -e "$R/etc/sddm.conf.d/hoangducdt.conf" ]; then return 0; fi
    rm -rf -- "$R/usr/share/sddm/themes/hoangducdt"
}

pac() { [ -x "$R/usr/bin/pacman" ] && "$R/usr/bin/pacman" "$@"; }
mark_sddm() {
    [ ! -e "$KEEP/sddm" ] && [ ! -e "$GONE" ] || return 0
    [ "$(cat -- "$KEEP/replaced" 2>/dev/null || true)" = sddm.service ] || written_by_sell "$R/etc/sddm.conf.d/hoangducdt.conf" || return 0
    if grep -qs 'weston --shell=kiosk' "$R"/etc/sddm.conf.d/*hoangducdt-wayland.conf; then printf 'sddm\nweston\n'; else echo sddm; fi > "$KEEP/sddm"
}
remove_sddm() {
    local p why d
    [ -e "$KEEP/sddm" ] && [ ! -d "$LIB/login-broken" ] || return 0
    if [ -z "$R" ] && systemctl -q is-active sddm.service; then return 0; fi
    while IFS= read -r p; do
        pac -Qq -- "$p" >/dev/null 2>&1 || continue
        grep -qsxF -- "$p" "$GONE" || echo "$p" >> "$GONE"
        why=$(LC_ALL=C pac -R --noconfirm -- "$p" 2>&1 >/dev/null </dev/null) || true
        pac -Qq -- "$p" >/dev/null 2>&1 || continue
        sed -i "/^$p\$/d" "$GONE"
        echo "login-ctl: $p was not removed: ${why##*$'\n'}" >&2
        [ "$p" != sddm ] || return 0
    done < "$KEEP/sddm"
    rm -f -- "$R"/etc/sddm.conf.d/{zz,20}-hoangducdt-wayland.conf "$R/etc/systemd/system/sddm.service.d/hoangducdt-tty-fallback.conf"
    rm -rf -- "$R/usr/share/sddm/themes/hoangducdt" "$R/var/lib/sddm"
    for d in etc/sddm.conf.d etc/systemd/system/sddm.service.d usr/share/sddm/themes usr/share/sddm; do rmdir -- "$R/$d" 2>/dev/null || true; done
    sys daemon-reload || true
    touch -- "$GONE"
    if grep -qs '^sddm:' "$R/etc/passwd" && ! "$R/usr/bin/userdel" -- sddm; then
        echo "login-ctl: the account sddm was not removed; the next sign-in tries again" >&2
        return 0
    fi
    rm -f -- "$KEEP/sddm"
}

# shellcheck disable=SC2016
ARCHIVE_REGULAR='cd -- "$1" && find . -mindepth 1 \( -type f -o -type d \) -printf "%P\0" | tar --null --no-recursion -T - -cf -'
copy_as_caller() {
    local src=$1 dst=$2 most=$3 uid gid
    uid=${PKEXEC_UID:-${SUDO_UID:-$(stat -c %u -- "$src")}}
    mkdir -m 700 -- "$dst" || return 1
    if [ "${SELL_TEST_EUID:-$(id -u)}" = 0 ] && [ "$uid" != 0 ]; then
        gid=$(getent passwd "$uid" | cut -d: -f4 || true); gid=${gid:-$(stat -c %g -- "$src")}
        setpriv --reuid="$uid" --regid="$gid" --clear-groups -- bash -c "$ARCHIVE_REGULAR" archive "$src"
    else
        bash -c "$ARCHIVE_REGULAR" archive "$src"
    fi | { head -c "$most"; [ "$(head -c 1 | wc -c)" = 0 ] || exit 3; } | (umask 077; tar -C "$dst" -xf - --no-same-owner --no-same-permissions) || {
        local st=("${PIPESTATUS[@]}")
        rm -rf -- "$dst"
        [ "${st[1]}" != 3 ] || return 3
        return 1
    }
    [ -z "$(find "$dst" ! -type f ! -type d -print -quit)" ] || { rm -rf -- "$dst"; return 1; }
}
take() {
    local from=$1 to=$2
    [ -d "$from" ] && ! [ -L "$from" ] || die "no such folder: $from"
    mkdir -p -- "$(dirname -- "$to")"
    rm -rf -- "$to"
    copy_as_caller "$from" "$to" "$MAX_BYTES" || { rc=$?; rm -rf -- "$to"; [ "$rc" != 3 ] || die "too large (over $MAX_BYTES bytes): $from"; die "the folder changed while copying: $from"; }
    [ "$(du -sb -- "$to" | cut -f1)" -le "$MAX_BYTES" ] || { rm -rf -- "$to"; die "too large: $from"; }
    chmod -R u=rwX,go=rX -- "$to"
}

system_list() {
    local f
    for f in "${SYS_PAM[@]}"; do echo "pam.d/$f etc/pam.d/$f"; done
    for f in "${SYS_UNITS[@]}"; do echo "units/$f etc/systemd/system/$f"; done
    echo "dbus/org.freedesktop.DisplayManager.conf etc/dbus-1/system.d/org.freedesktop.DisplayManager.conf"
    echo "polkit/50-sell-login.rules etc/polkit-1/rules.d/50-sell-login.rules"
    echo "sysusers.conf etc/sysusers.d/sell-login.conf"
}
system_drop() { local to; while read -r _ to; do rm -f -- "$R/$to.sell-new" "$R/$to.sell-old"; done < <(system_list); }
system_ready() {
    local from to
    system_drop
    while read -r from to; do
        if [ -f "$R/$to" ]; then cp -p -- "$R/$to" "$R/$to.sell-old" || { system_drop; return 1; }; fi
        [ -f "$1/system/$from" ] || continue
        mkdir -p -- "$(dirname -- "$R/$to")" && install -m644 -- "$1/system/$from" "$R/$to.sell-new" || { system_drop; return 1; }
    done < <(system_list)
    if [ -z "$R" ] && ! systemd-sysusers "$1/system/sysusers.conf"; then system_drop; return 1; fi
}
system_swap() {
    local to
    while read -r _ to; do
        [ ! -e "$R/$to.sell-new" ] || mv -fT -- "$R/$to.sell-new" "$R/$to" || return 1
    done < <(system_list)
    sys daemon-reload || return 1
    sys reload dbus.service || true
}
system_undo() {
    local to rc=0
    while read -r _ to; do
        if [ -e "$R/$to.sell-new" ]; then rm -f -- "$R/$to.sell-new"
        elif [ -e "$R/$to.sell-old" ]; then mv -fT -- "$R/$to.sell-old" "$R/$to" || rc=1
        elif [ ! -d "$R/$to" ]; then rm -f -- "$R/$to" || rc=1; fi
    done < <(system_list)
    [ "$rc" != 0 ] || system_drop
    sys daemon-reload || true
    return "$rc"
}
exchange() { if [ -e "$2" ]; then mv -T --exchange -- "$1" "$2"; else mv -T -- "$1" "$2"; fi; }
floor() { local a b; a=$(number "$KEEP/oldest"); b=$(number "$LIB/login/OLDEST"); echo $((a > b ? a : b)); }
settle() {
    [ -e "$KEEP/leaving" ] || return 0
    if [ -d "$LIB/login-previous" ] && [ "$(stat -c %i -- "$LIB/login-previous")" = "$(cat -- "$KEEP/leaving")" ]; then
        rm -rf -- "$LIB/login-broken"
        mv -T -- "$LIB/login-previous" "$LIB/login-broken"
    fi
    rm -f -- "$KEEP/leaving"
}
on_disk() { sync -f -- "$LIB" "$KEEP" "$R/etc"; }
retire() {
    local new=$LIB/login.new proven=$1 oldest
    oldest=$(number "$LIB/login/OLDEST")
    [ "$oldest" -le "$(number "$KEEP/oldest")" ] || echo "$oldest" > "$KEEP/oldest"
    if [ -d "$new" ]; then
        if [ "$proven" = 1 ]; then
            rm -rf -- "$LIB/login-previous"
            mv -T -- "$new" "$LIB/login-previous" || return 1
        else
            rm -rf -- "$new"
        fi
    fi
    if [ -d "$LIB/login-previous" ] && [ "$(number "$LIB/login-previous/VERSION")" -lt "$(number "$KEEP/oldest")" ]; then rm -rf -- "$LIB/login-previous"; fi
    rm -rf -- "$LIB/login-broken"
    rm -f -- "$KEEP/failures"
}
finish_swap() {
    local put="" proven=""
    read -r put proven < "$KEEP/swapping" || [ -z "$put" ] || return 1
    if [ -d "$LIB/login" ]; then
        system_ready "$LIB/login" && system_swap || return 1
        if [ "$put" = "$(stat -c %i -- "$LIB/login")" ]; then retire "$proven" || return 1
        elif [ "$proven" = 1 ]; then : > "$KEEP/good" || return 1; fi
    fi
    system_drop
    on_disk && rm -rf -- "$LIB/login.new" && rm -f -- "$KEEP/swapping"
}
alone() {
    install -d -m700 -- "$KEEP"
    exec 9> "$KEEP/lock"
    flock -w 5 9 || die "another change is running"
    if [ ! -e "$KEEP/swapping" ] || finish_swap; then settle
    elif [ "$1" = off ]; then echo "login-ctl: a change that was cut off could not be finished; turning it off all the same" >&2
    else die "a change that was cut off could not be finished"; fi
}
go_back() {
    local missing then=$1
    [ -d "$LIB/login-previous" ] || { echo "there is no previous version" >&2; return 1; }
    missing=$(good_version "$LIB/login-previous") || { echo "the previous version is incomplete: $missing" >&2; return 1; }
    [ "$(number "$LIB/login-previous/VERSION")" -ge "$(floor)" ] || { echo "the previous version is too old to be safe" >&2; return 1; }
    system_ready "$LIB/login-previous" || { echo "could not write the system files of the previous version; nothing was changed" >&2; return 1; }
    stat -c %i -- "$LIB/login" > "$KEEP/leaving"
    echo back > "$KEEP/swapping"
    on_disk || { system_drop; rm -f -- "$KEEP/leaving" "$KEEP/swapping"; echo "could not write to the disk; nothing was changed" >&2; return 1; }
    exchange "$LIB/login-previous" "$LIB/login"
    if ! system_swap; then
        exchange "$LIB/login-previous" "$LIB/login"
        rm -f -- "$KEEP/leaving"
        system_undo || { echo "could not put the system files back: run it again" >&2; return 1; }
        rm -f -- "$KEEP/swapping"
        echo "could not put the system files of the previous version in place; nothing was changed" >&2
        return 1
    fi
    system_drop
    if on_disk; then rm -f -- "$KEEP/swapping"; fi
    settle
    rm -f -- "$KEEP/failures"
    sys reset-failed sell-login.service || true
    sys "$then" --no-block sell-login.service
}

case "${1:-}" in install | look | on | off | autologin | previous | failed | tidy | remove) alone "$1" ;; esac
case "${1:-}" in
install)
    take "${2:?stage}" "$LIB/login.new"
    new=$LIB/login.new
    missing=$(good_version "$new") || { rm -rf -- "$new"; die "not a complete version: $missing"; }
    [ "$(number "$new/VERSION")" -ge "$(floor)" ] || { rm -rf -- "$new"; die "this version is older than the oldest safe one"; }
    chmod 755 -- "$new"/{sell-login,sell-login-pam,sell-login-rescue,sell-greeter,sell-safe}
    install -d -m700 -- "$KEEP"
    system_ready "$new" || { rm -rf -- "$new"; die "could not write its system files; the version from before stays"; }
    proven=0; [ ! -e "$KEEP/good" ] || proven=1
    echo "$(stat -c %i -- "$new") $proven" > "$KEEP/swapping"
    on_disk || { system_drop; rm -f -- "$KEEP/swapping"; rm -rf -- "$new"; die "could not write to the disk; the version from before stays"; }
    rm -f -- "$KEEP/good"
    exchange "$new" "$LIB/login"
    if ! system_swap; then
        if [ -d "$new" ]; then exchange "$new" "$LIB/login"; else mv -T -- "$LIB/login" "$new"; fi
        [ "$proven" = 0 ] || : > "$KEEP/good"
        rm -rf -- "$new"
        system_undo || die "could not put its system files in place, nor those from before back: run it again"
        rm -f -- "$KEEP/swapping"
        die "could not put its system files in place; the version from before stays"
    fi
    system_drop
    retire "$proven"
    if on_disk; then rm -f -- "$KEEP/swapping"; fi
    sys try-restart sell-login.service
    ;;
look)
    command -v jq >/dev/null || die "missing jq"
    take "${2:?stage}" "$LOOK.new"
    new=$LOOK.new
    bad() { rm -rf -- "$new"; die "$1"; }
    while IFS= read -r -d '' f; do
        [[ "${f#"$new/"}" =~ ^(config\.json|colors\.json|input\.txt|face|background\.[a-z0-9]{1,5}|fonts/[A-Za-z0-9._-]{1,80}\.(ttf|otf|ttc))$ ]] || bad "not a part of the look: ${f#"$new/"}"
    done < <(find "$new" -type f -print0)
    back=$(find "$new" -maxdepth 1 -name 'background.*' -printf '%f\n' | head -n1)
    jq --arg back "${back:+/var/lib/sell-login-look/$back}" '
        def keep($k): if type == "object" then with_entries(select(.key as $x | $k | index($x))) else {} end;
        { appearance: (.appearance | keep(["style","mode","colorSource","preset","customColor","userThemes","scale","density","font","language","transparency","highContrast","reduceMotion","animScale"])),
          time: (.time | keep(["hour12"])),
          sddm: ((.sddm | keep(["background","dim","position","clock","buttons","layout"])) + (if $back == "" then {} else {background: "file", file: $back} end)) }' \
        < "$new/config.json" > "$new/config.clean" 2>/dev/null || bad "config.json is not valid"
    mv -f -- "$new/config.clean" "$new/config.json"
    jq '{appearance: {language: (.appearance.language // "vi")}}' < "$new/config.json" > "$new/basic.json"
    if [ -e "$new/colors.json" ]; then jq -e 'type == "object"' < "$new/colors.json" >/dev/null 2>&1 || bad "colors.json is not valid"; fi
    {
        echo 'input {'
        echo '    keyboard {'
        numlock="" keys=""
        while IFS='=' read -r k v; do
            [[ "$v" =~ ^[A-Za-z0-9_,:()+-]{1,200}$ ]] || continue
            case $k in
            layout | variant | options | model) keys+="            $k \"$v\""$'\n' ;;
            numlock) [ "$v" != 1 ] || numlock=1 ;;
            esac
        done < <(cat -- "$new/input.txt" 2>/dev/null)
        [ -z "$keys" ] || printf '        xkb {\n%s        }\n' "$keys"
        [ -z "$numlock" ] || echo '        numlock'
        printf '    }\n}\n'
    } > "$new/niri.kdl"
    rm -f -- "$new/input.txt"
    [ ! -d "$LOOK/faces" ] || cp -a -- "$LOOK/faces" "$new/faces"
    if [ -e "$new/face" ]; then
        who=$(getent passwd "${PKEXEC_UID:-0}" | cut -d: -f1)
        mkdir -p -- "$new/faces"
        if [[ "$who" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]]; then mv -f -- "$new/face" "$new/faces/$who"; else rm -f -- "$new/face"; fi
    fi
    chmod -R u=rwX,go=rX -- "$new"
    exchange "$new" "$LOOK"
    rm -rf -- "$new"
    ;;
on)
    missing=$(good_version "$LIB/login") || die "not installed: $missing"
    for c in niri qs; do [ -n "$R" ] || command -v "$c" >/dev/null || die "$c is missing"; done
    [ -f "$R/etc/pam.d/system-login" ] || die "/etc/pam.d/system-login is missing: this is not an Arch-based system"
    install -d -m700 -- "$KEEP"
    old=$(front_manager) target=$(default_target)
    had_conf=""; [ ! -e "$CONF" ] || had_conf=1
    undo() {
        local back=1
        trap '' HUP INT TERM
        sys disable "${UNITS[@]}" || back=""
        if is_manager "$old"; then sys enable --force "$old" || back=""; fi
        if [[ "$target" =~ ^[A-Za-z0-9@._-]+\.target$ ]]; then sys set-default "$target" || back=""; fi
        rm -f -- "$KEEP/replaced" "$KEEP/target" "$CONF.new" || true
        [ -n "$had_conf" ] || rm -f -- "$CONF" || true
        [ -n "$back" ] || die "could not turn it on, and the sign-in screen from before is not fully back: systemctl enable --force ${old:-getty@tty1.service}"
        die "could not turn it on; the sign-in screen from before stays"
    }
    if [ "$old" != sell-login.service ]; then
        rm -f -- "$KEEP/replaced" "$KEEP/target" "$KEEP/sddm"
        if pac -Qq -- sddm >/dev/null 2>&1; then rm -f -- "$GONE"; fi
        if is_manager "$old"; then echo "$old" > "$KEEP/replaced" || undo; fi
        if [ "$target" != graphical.target ]; then echo "$target" > "$KEEP/target" || undo; fi
        carry_autologin || undo
        trap undo HUP INT TERM
        sys enable --force "${UNITS[@]}" || undo
        if [ "$target" != graphical.target ]; then sys set-default graphical.target || undo; fi
        trap - HUP INT TERM
    else
        sys enable --force "${UNITS[@]}"
        carry_autologin
    fi
    rm -f -- "$LIB/login-off"
    ;;
off)
    { : > "$LIB/login-off"; } 2>/dev/null || echo "login-ctl: could not note that it was turned off; an update may turn it on again" >&2
    now=$(front_manager)
    sys disable "${UNITS[@]}"
    old=$(cat -- "$KEEP/replaced" 2>/dev/null || true)
    if is_manager "$now"; then :
    elif is_manager "$old"; then
        sys enable --force "$old"
    else
        sys enable getty@tty1.service
        echo "login-ctl: no other login manager here, the next start has a text sign-in" >&2
    fi
    old=$(cat -- "$KEEP/target" 2>/dev/null || true)
    if ! is_manager "$now" && [[ "$old" =~ ^[A-Za-z0-9@._-]+\.target$ ]]; then sys set-default "$old"; fi
    rm -f -- "$KEEP/replaced" "$KEEP/target" "$KEEP/sddm"
    ;;
autologin)
    session=${2-}
    if [ -z "$session" ]; then
        rm -f -- "$CONF"
        if written_by_sell "$SDDM_AUTO"; then rm -f -- "$SDDM_AUTO"; fi
        exit 0
    fi
    good_session "$session" || die "no such session: $session"
    uid=${PKEXEC_UID:-}
    [[ "$uid" =~ ^[0-9]+$ ]] && [ "$uid" -ge 1000 ] || die "only for a person's own account (run through pkexec)"
    user=$(getent passwd "$uid" | cut -d: -f1)
    [[ "$user" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || die "no such user: $uid"
    write_autologin "$user" "$session"
    if written_by_sell "$SDDM_AUTO"; then rm -f -- "$SDDM_AUTO"; fi
    ;;
previous)
    go_back try-restart
    [ ! -d "$LIB/login-broken" ] || : > "$LIB/login-broken/BY_HAND"
    ;;
tidy)
    if [ "${2-}" = now ]; then
        tidy_sddm
        [ -d "$LIB/login" ] || rm -rf -- "$KEEP"
    elif is_on && [ -e "$KEEP/good" ] && { [ -n "$R" ] || systemctl -q is-active sell-login.service; }; then
        mark_sddm
        tidy_sddm
        remove_sddm
    fi
    ;;
failed)
    install -d -m700 -- "$KEEP"
    n=$(($(number "$KEEP/failures") + 1))
    echo "$n" > "$KEEP/failures"
    if [ "$n" -ge 2 ] && [ -d "$LIB/login-previous" ]; then go_back restart; fi
    ;;
remove)
    ! is_on || die "turn it off first"
    if [ -z "$R" ] && systemctl -q is-active sell-login.service; then die "it is still running: restart the computer first"; fi
    for f in "${SYS_PAM[@]}"; do rm -f -- "$R/etc/pam.d/$f"; done
    for f in "${SYS_UNITS[@]}"; do rm -f -- "$R/etc/systemd/system/$f"; done
    rm -f -- "$R/etc/dbus-1/system.d/org.freedesktop.DisplayManager.conf" "$R/etc/polkit-1/rules.d/50-sell-login.rules" "$R/etc/sysusers.d/sell-login.conf" "$CONF"
    rm -rf -- "$LIB"/login "$LIB"/login-{previous,broken,off} "$LIB/login.new" "$LOOK" "$LOOK.new" "$KEEP" "$R/var/lib/sell-login" "$R/var/lib/sell-greeter"
    sys daemon-reload
    if [ -z "$R" ]; then for u in sell-login sell-greeter; do userdel -- "$u" 2>/dev/null || true; done; fi
    ;;
status)
    echo "version=$(number "$LIB/login/VERSION")"
    echo "previous=$(number "$LIB/login-previous/VERSION")"
    echo "broken=$(number "$LIB/login-broken/VERSION")"
    echo "content=$(content "$LIB/login/CONTENT")"
    if [ -e "$LIB/login-broken/BY_HAND" ]; then echo byhand=1; else echo byhand=0; fi
    echo "brokencontent=$(content "$LIB/login-broken/CONTENT")"
    if is_on; then echo on=1; else echo on=0; fi
    if [ -e "$LIB/login-off" ]; then echo off=1; else echo off=0; fi
    if is_manager "$(front_manager)"; then echo other=1; else echo other=0; fi
    if [ -f "$LOOK/config.json" ]; then echo look=1; else echo look=0; fi
    if [ -f "$CONF" ]; then echo "autologin=$(sed -n 's/^AutoLoginUser=//p' "$CONF" | head -n1)"; fi
    if [ -z "$R" ] && systemctl -q is-active sell-login.service; then echo running=1; else echo running=0; fi
    ;;
*) usage; exit 2 ;;
esac
