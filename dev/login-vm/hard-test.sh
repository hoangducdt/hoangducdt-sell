#!/usr/bin/env bash
bad=0
lib=/usr/lib/hoangducdt/login
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; bad=1; fi; }
login() { runuser -u sell-greeter -- timeout 30 ask-login "$@" 2>&1 | tail -n1; }
vt() { cat /sys/class/tty/tty0/active; }
is() { systemctl is-active "${1:-sell-login}"; }
until_is() { for _ in $(seq "${3:-150}"); do [ "$(eval "$1")" = "$2" ] && break; sleep 0.1; done; eval "$1"; }
session_of() { loginctl list-sessions --no-legend | awk -v u="$1" '$3==u && $4=="seat0"{print $1}'; }
seat() { runuser -u "$1" -- busctl --system call org.freedesktop.DisplayManager /org/freedesktop/DisplayManager/Seat0 org.freedesktop.DisplayManager.Seat "${@:2}" 2>&1; }
lock() {
    local p
    p=$(busctl --system call org.freedesktop.login1 /org/freedesktop/login1 org.freedesktop.login1.Manager GetSession s "$(session_of "$1")" | cut -d'"' -f2)
    runuser -u "$1" -- busctl --system call org.freedesktop.login1 "$p" org.freedesktop.login1.Session SetLockedHint b true
}
pid() { systemctl show -P MainPID sell-login; }
fresh() { systemctl stop sell-login sell-greeter sell-login-rescue; systemctl reset-failed sell-login 2>/dev/null; systemctl start --no-block sell-login; until_is 'is sell-greeter' active >/dev/null; sleep 1; }
logout() { pkill -u an -x sleep; pkill -u binh -x sleep; until_is 'loginctl list-sessions --no-legend | grep -c "user  *tty[78]"' 0 >/dev/null; }

fresh
before=$(pid)
deep=$(printf 'a%.0s' {1..17})$(printf '(%.0s' {1..17})s$(printf ')%.0s' {1..17})
seat binh SwitchToUser "$deep" 0 >/dev/null
sleep 2
check "one odd message from another account does not stop the service" "$(pid)" "$before"

login an idle mk-an >/dev/null; until_is 'is sell-greeter' inactive >/dev/null
lock an; seat an SwitchToGreeter >/dev/null
until_is 'is sell-greeter' active >/dev/null; until_is vt tty1 >/dev/null; sleep 1
systemctl restart sell-login; sleep 4
systemctl kill sell-greeter; sleep 1
check "the service restarted while the greeter was up: a dead greeter comes back" "$(until_is 'is sell-greeter' active)" active
login binh idle mk-binh >/dev/null
check "and it goes away after a sign-in" "$(until_is 'is sell-greeter' inactive)" inactive
sleep 1; logout; until_is 'is sell-greeter' active >/dev/null

printf 'setsid sleep 4321 >/dev/null 2>&1 &\necho mark-of-an\n' > /home/an/.bash_profile; chown an: /home/an/.bash_profile
login an idle mk-an >/dev/null; until_is 'is sell-greeter' inactive >/dev/null; sleep 6
core() { awk '/core file size/{print $5}' "/proc/$1/limits"; }
helper=$(systemctl show -P MainPID "$(systemctl list-units --no-legend --plain 'sell-login-pam@*' | awk '{print $1; exit}')")
check "no core files of the helper, the usual limit for the session" "$(core "$helper") $(core "$(pgrep -u an -f 'sleep 1000' | head -n1)")" "0 $(core 1)"
check "what a session prints is not logged as the helper" "$(journalctl -b -o cat -t idle | grep -c mark-of-an) $(journalctl -b -o cat _COMM=sell-login-pam | grep -c mark-of-an)" "1 0"
pkill -u an -f 'sleep 1000'
check "a program left behind after signing out: the greeter still comes" "$(until_is 'is sell-greeter' active)" active
check "on VT 1" "$(until_is vt tty1)" tty1
check "that session is closing" "$(loginctl show-session -P State "$(session_of an | head -n1)")" closing
sleep 2; systemctl restart sell-login; sleep 3
check "also after a restart of the service" "$(until_is 'is sell-greeter' active) $(vt)" "active tty1"
pkill -u an -f 'sleep 4321'; printf 'exit 3\n' > /home/an/.bash_profile
sleep 2; login an sell-safe mk-an >/dev/null; sleep 5
check "a broken start file does not stop the safe session" "$(pgrep -u an -x niri >/dev/null && vt)" tty7
pkill -u an -x niri; rm -f /home/an/.bash_profile; sleep 2

systemctl mask --runtime --now polkit >/dev/null 2>&1
systemctl stop sell-login sell-greeter; systemctl reset-failed; systemctl start --no-block sell-login
check "without polkit: the rescue screen comes" "$(until_is 'is sell-login-rescue' active 900)" active
systemctl unmask --runtime polkit >/dev/null 2>&1; systemctl start polkit

mv "$lib/sell-login-rescue" "$lib/rescue.off"; printf '#!/bin/sh\nexit 1\n' > "$lib/sell-login-rescue"; chmod 755 "$lib/sell-login-rescue"
mv "$lib/sell-login" "$lib/sell-login.off"
systemctl stop sell-login sell-greeter sell-login-rescue; systemctl reset-failed; systemctl start --no-block sell-login
sleep 8; chvt 3; sleep 20
check "a rescue screen that keeps failing leaves the text console alone" "$(vt)" tty3
mv "$lib/sell-login.off" "$lib/sell-login"
mv "$lib/sell-greeter" "$lib/greeter.off"; cp "$lib/sell-login-rescue" "$lib/sell-greeter"
systemctl stop sell-login sell-greeter sell-login-rescue; systemctl reset-failed; systemctl start --no-block sell-login
sleep 15; chvt 3; sleep 40
check "also while the greeter fails too" "$(vt)" tty3
mv "$lib/greeter.off" "$lib/sell-greeter"; mv -f "$lib/rescue.off" "$lib/sell-login-rescue"
chvt 1; systemctl stop sell-login sell-greeter sell-login-rescue
exit "$bad"
