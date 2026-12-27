#!/usr/bin/env bash
bad=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; bad=1; fi; }
login() { runuser -u sell-greeter -- timeout 30 ask-login "$@" 2>&1 | tail -n1; }
session_of() { loginctl list-sessions --no-legend | awk -v u="$1" '$3==u && $4=="seat0"{print $1}'; }
vt() { cat /sys/class/tty/tty0/active; }
is() { systemctl is-active "$1"; }
until_is() { for _ in $(seq "${3:-100}"); do [ "$(eval "$1")" = "$2" ] && break; sleep 0.1; done; eval "$1"; }
field() { python3 -I -c 'import json,sys; print(eval(sys.argv[1], {"s": json.load(open("/var/lib/sell-greeter/state.json"))}))' "$1"; }
switch() { runuser -u "$1" -- busctl --system call org.freedesktop.DisplayManager /org/freedesktop/DisplayManager/Seat0 org.freedesktop.DisplayManager.Seat SwitchToGreeter 2>&1; }

check "the greeter comes up at boot" "$(until_is 'is sell-greeter' active)" active
check "on VT 1" "$(until_is vt tty1)" tty1
sleep 1
check "users" "$(field '[u["name"] for u in s["users"]]')" "['an', 'binh']"
check "sessions" "$(field 'sorted(x["id"] for x in s["sessions"])')" "['idle', 'niri', 'sell-safe', 'trial']"
check "nobody else may talk to the service" "$(runuser -u an -- python3 -I -c 'import socket; s=socket.socket(socket.AF_UNIX); s.connect("/run/sell-login/greeter.sock"); s.settimeout(5); print(s.recv(10))' 2>&1 | tail -n1)" "b''"
check "nobody else may take the name" "$(runuser -u an -- busctl --system call org.freedesktop.DBus /org/freedesktop/DBus org.freedesktop.DBus RequestName su org.freedesktop.DisplayManager 0 2>&1 | grep -ci 'denied\|not allowed')" 1

login an idle mk-an >/dev/null
check "the greeter stops after a sign-in" "$(until_is 'is sell-greeter' inactive)" inactive
check "session on VT 7" "$(vt)" tty7
sleep 6
s=$(session_of an)
check "an unlocked session may not switch" "$(switch an | grep -c 'Access denied\|only the locked')" 1
check "another account may not switch" "$(switch binh | grep -c 'Access denied\|only the locked')" 1
p=$(busctl --system call org.freedesktop.login1 /org/freedesktop/login1 org.freedesktop.login1.Manager GetSession s "$s" | cut -d'"' -f2)
runuser -u an -- env XDG_SESSION_ID="$s" busctl --system call org.freedesktop.login1 "$p" org.freedesktop.login1.Session SetLockedHint b true
check "locked: may switch" "$(switch an)" ""
check "greeter again" "$(until_is 'is sell-greeter' active)" active
check "VT 1 in front" "$(until_is vt tty1)" tty1
sleep 1
check "the greeter knows who is in" "$(field '[u["signedIn"] for u in s["users"]] + [s["canLeave"], s["last"]["user"], s["last"]["sessions"]["an"]]')" "[True, False, True, 'an', 'idle']"
login binh idle mk-binh >/dev/null
check "second user on VT 8" "$(until_is vt tty8)" tty8
until_is 'is sell-greeter' inactive >/dev/null
sleep 6; pkill -u binh -x sleep
check "the greeter returns when the front session ends" "$(until_is 'is sell-greeter' active)" active
login an idle mk-an >/dev/null
check "back to the first session" "$(until_is vt tty7)" tty7
until_is 'is sell-greeter' inactive >/dev/null
runuser -u binh -- gdbus emit --system --dest org.freedesktop.DisplayManager --object-path /org/freedesktop/login1 \
    --signal org.freedesktop.login1.Manager.SessionRemoved "'$s'" "objectpath '/x'" >/dev/null 2>&1
sleep 2; check "a forged signal does not bring the greeter up" "$(vt) $(is sell-greeter)" "tty7 inactive"
systemctl restart sell-login; sleep 2
check "a restarted service leaves the session alone" "$(vt) $(is sell-greeter) $(session_of an)" "tty7 inactive $s"
pkill -u an -x sleep; until_is 'is sell-greeter' active >/dev/null; sleep 1
login an idle mk-an >/dev/null; until_is 'is sell-greeter' inactive >/dev/null; pkill -u an -x sleep
until_is 'is sell-greeter' active >/dev/null; sleep 1
check "a session that ends at once is reported" "$(field 's["ended"]')" an

echo crash > /run/stub; systemctl kill sell-greeter; sleep 1
check "a crashing greeter leads to the rescue screen" "$(until_is 'is sell-login-rescue' active 200)" active
check "in basic mode before that" "$(field 's["shownMode"]')" basic
check "with the reason" "$(cat /run/sell-login/reason)" "the sign-in screen stopped"
echo good > /run/stub
login an idle mk-an >/dev/null
check "signed in from rescue: it stops" "$(until_is 'is sell-login-rescue' inactive)" inactive
pkill -u an -x sleep
check "then the full greeter again" "$(until_is 'is sell-greeter' active)" active
sleep 1; check "in full mode" "$(field 's["shownMode"]')" full
echo dead > /run/stub; systemctl kill sell-greeter
check "a greeter that never starts" "$(until_is 'is sell-login-rescue' active 200)" active
echo good > /run/stub
systemctl stop sell-login sell-login-rescue
printf 'AutoLoginUser=an\nAutoLoginSession=idle\n' > /etc/sell-login.conf
rm -f /run/sell-login-pam/autologin-used
exit "$bad"
