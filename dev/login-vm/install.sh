#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
install -Dm755 "$repo/scripts/login-ctl.sh" /usr/lib/hoangducdt/login-ctl
if [ -n "${GREETER:-}" ]; then install -m755 "$here/$GREETER" "$repo/login/greeter/sell-greeter"; fi
HOME=/root "$repo/scripts/login-build.sh" /tmp/login-stage
/usr/lib/hoangducdt/login-ctl install /tmp/login-stage
mkdir -p /tmp/login-look
printf '{"sddm":{"buttons":{"keyboard":true}}}\n' > /tmp/login-look/config.json
printf 'numlock=1\nlayout=us\n' > /tmp/login-look/input.txt
/usr/lib/hoangducdt/login-ctl look /tmp/login-look
sed -i 's/EGL_MESA_device_software/EGL_SELL_vm_only_ignored/g' /usr/bin/niri
install -Dm755 /dev/stdin /usr/local/bin/ask-login <<'P'
#!/usr/bin/env python3
import socket
import sys
user, session, *answers = sys.argv[1:]
s = socket.socket(socket.AF_UNIX)
s.connect("/run/sell-login-pam.sock")
f = s.makefile("rw")
print(user, session, sep="\n", file=f, flush=True)
for line in f:
    print(line, end="", flush=True)
    if line.startswith(("ask ", "secret ")):
        if not answers:
            break
        print(answers.pop(0), file=f, flush=True)
P
cat > /usr/share/wayland-sessions/trial.desktop <<'P'
[Desktop Entry]
Name=Trial
Exec=env LIBGL_ALWAYS_SOFTWARE=1 niri --session -c /etc/trial.kdl
DesktopNames=niri
P
cat > /etc/trial.kdl <<'P'
hotkey-overlay { skip-at-startup; }
layout { background-color "#1f4d3a"; }
P
echo "spawn-at-startup \"qs\" \"-n\" \"-p\" \"$repo/shell.qml\"" >> /etc/trial.kdl
printf '[Desktop Entry]\nName=Idle\nExec=sleep 1000\n' > /usr/share/wayland-sessions/idle.desktop
systemctl restart polkit
systemctl start sell-login-pam.socket
