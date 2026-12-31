#!/usr/bin/env bash
bad=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: got '$2', want '$3'"; bad=1; fi; }
has() { if [[ "$2" == *"$3"* ]]; then echo "ok   $1"; else echo "FAIL $1: '$2' has no '$3'"; bad=1; fi; }
login() { runuser -u sell-greeter -- timeout 30 ask-login "$@" 2>&1; }
session_of() { loginctl list-sessions --no-legend | awk -v u="$1" '$3==u && $4=="seat0"{print $1}'; }
vt() { cat /sys/class/tty/tty0/active; }

faillock --user an --reset
has "wrong password" "$(login an idle no)" "failed Authentication failure"
has "unknown user" "$(login nobody-here idle no)" "failed "
has "root" "$(login root idle '')" "failed "
has "a path as session" "$(login an ../../etc/passwd mk-an)" "failed this session is not installed"
has "another account at the socket" "$(runuser -u binh -- ask-login an idle mk-an 2>&1)" "Permission denied"
usermod -s /usr/bin/nologin binh; has "no login shell" "$(login binh idle mk-binh)" "failed "; usermod -s /bin/bash binh
faillock --user binh --reset

chage -d 0 an
out=$(login an idle mk-an mk-an new-Pass-39 new-Pass-39); has "an expired password is changed" "$out" "done "
sleep 1; s=$(session_of an); has "session id is reported" "$out" "done $s"
check "VT 7" "$(vt)" tty7
p=$(loginctl show-session "$s" -p Class -p Type -p Desktop -p VTNr | sort | tr '\n' ' ')
check "logind session" "$p" "Class=user Desktop=idle Type=wayland VTNr=7 "
pid=$(pgrep -u an -x sleep)
e=$(tr '\0' '\n' < "/proc/$pid/environ")
has "seat path for user switching" "$e" "XDG_SEAT_PATH=/org/freedesktop/DisplayManager/Seat0"
has "HOME" "$e" "HOME=/home/an"
check "no helper secrets in the environment" "$(grep -c "NOTIFY\|LISTEN\|INVOCATION" <<< "$e")" 0
check "groups of the session" "$(ps -o group= -o supgrp= -p "$pid" | tr -s ' ')" "$(id -gn an) $(id -Gn an | tr ' ' ,)"
check "no open descriptor beyond stdio" "$(find "/proc/$pid/fd" -mindepth 1 | wc -l)" 3
systemctl restart sell-login-pam.socket; systemctl daemon-reexec; systemctl stop 'sell-login-pam@*' 2>/dev/null; sleep 1
check "the session survives restarts and a stop" "$(pgrep -u an -x sleep)" "$pid"

chvt 1; sleep 0.5
check "same user again goes back" "$(login an trial new-Pass-39 | tail -n1)" "done $s"
sleep 1; check "back on VT 7" "$(vt)" tty7
check "still one session" "$(session_of an | wc -l)" 1
f=/run/sell-login-unlock/$s
check "stamp owner and mode" "$(stat -c '%U %a' "$f")" "root 644"
check "stamp is fresh" "$(awk -v a="$(cat "$f")" '{print ($1-a >= 0 && $1-a < 5)}' /proc/uptime)" 1
check "nobody else can stamp" "$(runuser -u an -- sh -c "echo 9 > $f" 2>/dev/null; echo $?)" 1

check "the log is not for everyone" "$(login an :log new-Pass-39 | tail -n1)" "failed this account cannot read the log"
install /usr/bin/bash /opt/qs; systemd-run -q --wait /opt/qs -c 'echo trial line; sleep 1; true'; usermod -aG systemd-journal binh
has "the log for one who may read it" "$(login binh :log mk-binh)" "log trial line"
check "the log needs the password" "$(login binh :log falsch | grep -c '^log')" 0
check "reading the log opens no session" "$(session_of binh)" ""

has "second user" "$(login binh idle mk-binh)" "done "
sleep 1; check "VT 8" "$(vt)" tty8
pkill -u binh -x sleep; sleep 1; check "the session closes" "$(session_of binh)" ""
kill -9 "$(loginctl show-session "$s" -p Leader --value)"; sleep 1
check "kill -9 of the helper closes the session" "$(pgrep -u an -x sleep)$(session_of an)" ""

printf 'AutoLoginUser=an\nAutoLoginSession=idle\n' > /etc/sell-login.conf
/usr/bin/systemctl start sell-login-autologin 2>/dev/null; check "automatic sign-in cannot be asked for" "$(session_of an)" ""
rm -f /etc/sell-login.conf
echo an:mk-an | chpasswd
exit "$bad"
