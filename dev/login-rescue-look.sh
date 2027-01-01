#!/usr/bin/env bash
set -uo pipefail
usage() {
    cat >&2 <<'EOF'
login-rescue-look.sh [seconds]   (root) shows the rescue sign-in screen for a while on the real computer, then
goes back to the session in front. Runs in its own systemd unit, so closing the terminal does not stop the way
back. Nothing is counted as a failure. Read the result with: journalctl -u sell-rescue-look -u sell-login-rescue
EOF
    exit 2
}
seconds=${1:-30}
[[ "$seconds" =~ ^[0-9]{1,3}$ ]] && [ "$(id -u)" = 0 ] || usage
if [ "${2:-}" != inside ]; then
    exec systemd-run --quiet --collect --unit=sell-rescue-look --property=TimeoutStopSec=30 bash "$(readlink -f "$0")" "$seconds" inside
fi
folder=/run/systemd/system/sell-login-rescue.service.d
drop=$folder/sell-rescue-look.conf
start=/usr/lib/hoangducdt/login/sell-login-pam
vt=$(sed 's/^tty//' /sys/class/tty/tty0/active)
[ "$vt" -ge 7 ] || { echo "no session in front (VT $vt)" >&2; exit 1; }
was=$(systemctl is-active sell-login.service)
version() { /usr/lib/hoangducdt/login-ctl status | grep -E '^(version|previous|broken)=' | paste -sd' ' -; }
back() {
    trap - EXIT TERM INT
    timeout 5 chvt "$vt"
    systemctl stop sell-login-rescue.service
    [ "$(cat /sys/class/tty/tty0/active)" = "tty$vt" ] || timeout 5 chvt "$vt"
    rm -f -- "$drop"
    rmdir --ignore-fail-on-non-empty -- "$folder" 2>/dev/null
    systemctl daemon-reload
    systemctl reset-failed sell-login-rescue.service 2>/dev/null
    [ "$was" != active ] || systemctl start sell-login.service
    echo "after: $(version), sell-login $(systemctl is-active sell-login.service), sell-greeter $(systemctl is-active sell-greeter.service), $(cat /sys/class/tty/tty0/active)"
}
echo "before: $(version), sell-login $was, tty$vt"
stop_here() { echo "nothing was shown: $1" >&2; exit 1; }
[ ! -e "$drop" ] || stop_here "$drop is already there"
trap back EXIT
trap 'exit 1' TERM INT
mkdir -p -- "$folder" || stop_here "cannot make $folder"
printf '[Service]\nRestart=no\nRuntimeMaxSec=%s\nExecStartPre=\nExecStartPre=+%s front-for-repair\n' "$((seconds + 10))" "$start" > "$drop" || stop_here "cannot write $drop"
systemctl daemon-reload || stop_here "systemd did not read it"
now=$(systemctl show sell-login-rescue.service -p Restart -p ExecStartPre)
[[ "$now" == *"Restart=no"* && "$now" == *front-for-repair* && "$now" != *login-ctl* ]] || stop_here "the failure counter is still on"
systemctl stop sell-login.service
systemctl start sell-login-rescue.service
sleep "$seconds"
echo "shown: sell-login-rescue $(systemctl is-active sell-login-rescue.service), $(cat /sys/class/tty/tty0/active)"
