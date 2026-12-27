#!/usr/bin/env bash
bad=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; bad=1; fi; }
login() { runuser -u sell-greeter -- timeout 60 ask-login "$@" 2>&1 | tail -n1; }
vt() { cat /sys/class/tty/tty0/active; }
is() { systemctl is-active "$1"; }
until_is() { for _ in $(seq "${3:-300}"); do [ "$(eval "$1")" = "$2" ] && break; sleep 0.1; done; eval "$1"; }
shell_of() { runuser -u an -- env XDG_RUNTIME_DIR=/run/user/1000 WAYLAND_DISPLAY=wayland-1 qs ipc -p /usr/lib/hoangducdt/greeter/shell.qml call "$@" 2>&1; }
hint() { loginctl show-session "$(loginctl list-sessions --no-legend | awk '$3=="an" && $4=="seat0"{print $1}')" -p LockedHint --value; }

until_is 'is sell-greeter' active >/dev/null
login an trial mk-an >/dev/null
check "an on VT 7" "$(until_is vt tty7)" tty7
check "the shell answers" "$(until_is 'shell_of shell state | grep -c openPanel' 1 600)" 1
shell_of session switchUser >/dev/null
check "switching locks first, then shows the greeter" "$(until_is 'is sell-greeter' active)" active
check "locked" "$(hint)" yes
sleep 3
login an trial falsch >/dev/null; sleep 1
check "a wrong password leaves it locked" "$(hint) $(vt)" "yes tty1"
runuser -u sell-greeter -- timeout 30 ask-login :back x >/dev/null
check "back without a password" "$(until_is vt tty7)" tty7
sleep 2
check "is still locked" "$(hint)" yes
shell_of session switchUser >/dev/null
check "switch from the lock screen" "$(until_is 'is sell-greeter' active)" active
sleep 2
login an trial mk-an >/dev/null
check "the password from the greeter opens the lock" "$(until_is hint no 100)" no
check "on VT 7" "$(vt)" tty7
shell_of lock lock >/dev/null; until_is hint yes 50 >/dev/null; sleep 1
check "a later lock is not opened by the old mark" "$(hint)" yes
exit "$bad"
