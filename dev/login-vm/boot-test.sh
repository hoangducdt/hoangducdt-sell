#!/usr/bin/env bash
bad=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; bad=1; fi; }
session_of() { loginctl list-sessions --no-legend | awk -v u="$1" '$3==u && $4=="seat0"{print $1}'; }
is() { systemctl is-active "$1"; }
until_is() { for _ in $(seq 150); do [ "$(eval "$1")" = "$2" ] && break; sleep 0.1; done; eval "$1"; }
if [ "$1" = prepare ]; then
    printf 'AutoLoginUser=an\nAutoLoginSession=idle\n' > /etc/sell-login.conf
    /usr/lib/hoangducdt/login-ctl on
    exit
fi
check "signed in at boot" "$(session_of an | wc -l)" 1
check "in front" "$(cat /sys/class/tty/tty0/active)" tty7
check "without a greeter" "$(is sell-greeter)" inactive
check "nothing failed" "$(systemctl --failed --no-legend)" ""
check "an automatic sign-in that lasts marks the version as good" "$(until_is "test -e /var/lib/sell-login-ctl/good; echo \$?" 0)" 0
pkill -u an -x sleep
check "after signing out: the greeter" "$(until_is 'is sell-greeter' active)" active
check "not signed in again" "$(session_of an)" ""
check "no text sign-in on VT 1" "$(is getty@tty1)" inactive
exit "$bad"
