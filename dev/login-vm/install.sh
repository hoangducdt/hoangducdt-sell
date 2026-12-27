#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
gcc -std=gnu17 -O2 -Wall -Wextra -Werror -D_FORTIFY_SOURCE=3 -fstack-protector-strong -fPIE -pie -Wl,-z,relro,-z,now \
    "$here/pam/sell-login-pam.c" -o /tmp/sell-login-pam -lpam -lsystemd
install -Dm755 /tmp/sell-login-pam /usr/lib/hoangducdt/login/sell-login-pam
(cd "$here" && HOME=/root GOFLAGS=-mod=mod GOTOOLCHAIN=local CGO_ENABLED=0 go build -trimpath -o /usr/lib/hoangducdt/login/ ./cmd/...)
install -Dm755 "$here/${GREETER:-greeter/sell-greeter}" /usr/lib/hoangducdt/login/sell-greeter
if [ -d "$here/shell" ]; then
    rm -rf /usr/lib/hoangducdt/greeter
    cp -r "$here/shell" /usr/lib/hoangducdt/greeter
    install -Dm644 "$here/greeter/greeter.kdl" /usr/lib/hoangducdt/greeter/greeter.kdl
    install -d /var/lib/sell-login-look
    printf '{"sddm":{"buttons":{"keyboard":true}}}\n' > /var/lib/sell-login-look/config.json
fi
[ -x /usr/lib/hoangducdt/login/sell-login-rescue ] || printf '#!/bin/sh\nexec sleep infinity\n' | install -Dm755 /dev/stdin /usr/lib/hoangducdt/login/sell-login-rescue
install -Dm644 -t /etc/dbus-1/system.d "$here"/system/dbus/*
install -Dm644 -t /etc/pam.d "$here"/system/pam.d/*
install -Dm644 -t /etc/systemd/system "$here"/system/units/*
install -Dm644 "$here/system/polkit/50-sell-login.rules" /etc/polkit-1/rules.d/50-sell-login.rules
install -Dm644 "$here/system/sysusers.conf" /etc/sysusers.d/sell-login.conf
systemd-sysusers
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
[ -f /usr/lib/hoangducdt/greeter/shell.qml ] && echo 'spawn-at-startup "qs" "-n" "-p" "/usr/lib/hoangducdt/greeter/shell.qml"' >> /etc/trial.kdl
printf '[Desktop Entry]\nName=Idle\nExec=sleep 1000\n' > /usr/share/wayland-sessions/idle.desktop
systemctl daemon-reload
systemctl restart polkit
systemctl reload dbus-broker 2>/dev/null || systemctl reload dbus
systemctl start sell-login-pam.socket
