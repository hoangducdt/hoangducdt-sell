#!/usr/bin/env bash
bad=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; bad=1; fi; }
is() { systemctl is-active "$1"; }
until_is() { for _ in $(seq "${3:-300}"); do [ "$(eval "$1")" = "$2" ] && break; sleep 0.1; done; eval "$1"; }
fresh() { systemctl stop sell-login sell-greeter sell-login-rescue; systemctl reset-failed sell-login 2>/dev/null; systemctl start --no-block sell-login; }
vt() { cat /sys/class/tty/tty0/active; }
case "$1" in
break)
    case "$2" in
    niri) mv /usr/bin/niri /usr/bin/niri.off ;;
    qs) mv /usr/bin/qs /usr/bin/qs.off ;;
    service) mv /usr/lib/hoangducdt/login/sell-login /usr/lib/hoangducdt/login/sell-login.off ;;
    esac
    fresh
    check "$2 broken: the rescue screen comes" "$(until_is 'is sell-login-rescue' active 600)" active
    check "on VT 1" "$(until_is vt tty1)" tty1
    sleep 2
    check "and stays" "$(is sell-login-rescue)" active
    ;;
previous)
    ctl=/usr/lib/hoangducdt/login-ctl
    good=$("$ctl" status | sed -n 's/^version=//p')
    echo $((good + 1)) > /tmp/login-stage/VERSION
    printf '#!/bin/sh\nexit 1\n' > /tmp/login-stage/sell-greeter
    touch /var/lib/sell-login-ctl/good
    "$ctl" install /tmp/login-stage
    fresh
    check "the new version is broken: the rescue screen comes" "$(until_is 'is sell-login-rescue' active 600)" active
    check "the good version is kept" "$("$ctl" status | grep previous)" "previous=$good"
    fresh
    check "the second time the good version comes back" "$(until_is "$ctl status | grep ^version" "version=$good" 600)" "version=$good"
    check "and its sign-in screen draws" "$(until_is 'journalctl -b -u sell-greeter -o cat -n 1 >/dev/null; is sell-greeter' active 300)" active
    sleep 25
    check "and stays" "$(is sell-greeter) $(is sell-login-rescue)" "active inactive" ;;
basic)
    printf '#!/bin/sh\n[ "$SELL_LOGIN_MODE" = basic ] || exit 1\nexec /usr/bin/qs.real "$@"\n' > /tmp/qs
    mv /usr/bin/qs /usr/bin/qs.real
    install -m755 /tmp/qs /usr/bin/qs
    fresh
    check "the plain sign-in screen after two failures" "$(until_is 'cat /run/sell-login/mode' basic 600)" basic
    sleep 25
    check "it draws and stays" "$(is sell-greeter) $(is sell-login-rescue)" "active inactive"
    mv /usr/bin/qs.real /usr/bin/qs ;;
in) check "signed in from the rescue screen" "$(until_is vt tty7)" tty7
    check "as an" "$(loginctl list-sessions --no-legend | awk '$4=="seat0" && $6=="user"{print $3}')" an ;;
out) pkill -u an -x sleep; pkill -u an -x niri
    check "back on VT 1" "$(until_is vt tty1)" tty1 ;;
fix) for f in /usr/bin/niri /usr/bin/qs /usr/lib/hoangducdt/login/sell-login; do [ -e "$f.off" ] && mv "$f.off" "$f"; done ;;
esac
exit "$bad"
