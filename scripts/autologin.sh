#!/usr/bin/env bash
set -euo pipefail
umask 022
usage() {
    cat <<'EOF'
SDDM's automatic login, from Settings → Màn đăng nhập → Tài khoản (6.157.6; lib/account.js).
  autologin.sh set <session>   (root, via pkexec) the person who asked (PKEXEC_UID, never an argument)
      logs in by themself into <session> (a .desktop in /usr/share/wayland-sessions or xsessions):
      /etc/sddm.conf.d/zz-hoangducdt-autologin.conf
  autologin.sh clear           (root) removes that file (a file there not ours is left as it is)
AUTOLOGIN_CONF / AUTOLOGIN_SESSIONS: tests only (pkexec drops the environment, so the real call always
uses the system paths; PKEXEC_UID is what pkexec itself sets).
EOF
}

CONF=${AUTOLOGIN_CONF:-/etc/sddm.conf.d/zz-hoangducdt-autologin.conf}
SESSIONS=${AUTOLOGIN_SESSIONS:-/usr/share/wayland-sessions:/usr/share/xsessions}
MARK="# hoangducdt: automatic login (Settings → Login → Account). Delete to log in with the password again."
die() { echo "autologin: $*" >&2; exit 1; }

ours() {
    [ -e "$CONF" ] || [ -L "$CONF" ] || return 0
    [ -f "$CONF" ] && ! [ -L "$CONF" ] || return 1
    local first
    IFS= read -r first < "$CONF" || true
    [ "$first" = "$MARK" ]
}

case "${1:-}" in
set)
    session=${2:-}
    [[ "$session" =~ ^[A-Za-z0-9._-]+\.desktop$ ]] || die "bad session: $session"
    found=""
    IFS=: read -ra dirs <<< "$SESSIONS"
    for d in "${dirs[@]}"; do [ -f "$d/$session" ] && found=1; done
    [ -n "$found" ] || die "no such session: $session"
    uid=${PKEXEC_UID:-}
    [[ "$uid" =~ ^[0-9]+$ ]] && [ "$uid" -ge 1000 ] || die "only for a person's own account (run through pkexec)"
    user=$(getent passwd "$uid" | cut -d: -f1)
    [[ "$user" =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || die "no such user: $uid"
    ours || die "$CONF was not written by the shell: left as it is"
    mkdir -p -- "$(dirname -- "$CONF")"
    printf '%s\n[Autologin]\nUser=%s\nSession=%s\nRelogin=false\n' "$MARK" "$user" "$session" > "$CONF.new"
    chmod 644 -- "$CONF.new"
    mv -f -- "$CONF.new" "$CONF"
    ;;
clear)
    [ -e "$CONF" ] || [ -L "$CONF" ] || exit 0
    ours || die "$CONF was not written by the shell: left as it is"
    rm -f -- "$CONF"
    ;;
*) usage; exit 2 ;;
esac
