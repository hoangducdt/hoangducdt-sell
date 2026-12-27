#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
gcc -std=gnu17 -O2 -Wall -Wextra -Werror -D_FORTIFY_SOURCE=3 -fstack-protector-strong pam.c -o /usr/local/bin/sell-login-pam -lpam
(cd rescue && HOME=/root GOFLAGS=-mod=mod GOTOOLCHAIN=local CGO_ENABLED=0 go build -o /usr/local/bin/sell-login-rescue .)
for u in sell-login sell-greeter; do id "$u" >/dev/null 2>&1 || useradd -r -M -d "/var/lib/$u" -s /usr/bin/nologin "$u"; done
install -d -o sell-greeter -g sell-greeter -m 700 /var/lib/sell-greeter
cat > /etc/pam.d/sell-login <<'P'
auth       include   system-login
-auth      optional  pam_gnome_keyring.so
account    include   system-login
password   include   system-login
session    include   system-login
-session   optional  pam_gnome_keyring.so auto_start
P
cat > /etc/pam.d/sell-login-greeter <<'P'
auth       required  pam_permit.so
account    required  pam_permit.so
session    required  pam_unix.so
session    required  pam_systemd.so class=greeter type=wayland
P
cat > /etc/systemd/system/sell-login-pam.socket <<'P'
[Socket]
ListenStream=/run/sell-login-pam.sock
SocketUser=sell-greeter
SocketMode=0600
Accept=yes
MaxConnections=8
P
cat > /etc/systemd/system/sell-login-pam@.service <<'P'
[Unit]
CollectMode=inactive-or-failed
RefuseManualStop=yes
[Service]
ExecStart=/usr/local/bin/sell-login-pam
StandardInput=socket
StandardOutput=null
StandardError=journal
KillMode=process
P
cat > /etc/systemd/system/sell-greeter.service <<'P'
[Unit]
Conflicts=getty@tty1.service
After=systemd-user-sessions.service getty@tty1.service systemd-logind.service
[Service]
User=sell-greeter
PAMName=sell-login-greeter
TTYPath=/dev/tty1
TTYReset=yes
TTYVHangup=yes
StandardInput=tty
StandardOutput=journal
StandardError=journal
Environment=XDG_SEAT=seat0 XDG_VTNR=1 HOME=/var/lib/sell-greeter LIBGL_ALWAYS_SOFTWARE=1
ExecStartPre=+/usr/local/bin/sell-login-pam greeter
ExecStart=/usr/bin/niri -c /etc/sell-greeter.kdl
P
sed -e 's|^ExecStart=.*|ExecStart=/usr/local/bin/sell-login-rescue|; /^\[Service\]/a ExecStopPost=+/usr/local/bin/sell-login-pam reset' /etc/systemd/system/sell-greeter.service > /etc/systemd/system/sell-login-rescue.service
cat > /etc/sell-greeter.kdl <<'P'
input { disable-power-key-handling; }
hotkey-overlay { skip-at-startup; }
layout { background-color "#5b2333"; }
spawn-at-startup "foot" "sh" "-c" "echo GREETER; id -un; sleep infinity"
P
cat > /etc/polkit-1/rules.d/50-sell-login.rules <<'P'
polkit.addRule(function(action, subject) {
    if (subject.user !== "sell-login") return polkit.Result.NOT_HANDLED;
    if (action.id === "org.freedesktop.systemd1.manage-units" && action.lookup("unit") === "sell-greeter.service"
        && ["start", "stop"].indexOf(action.lookup("verb")) >= 0) return polkit.Result.YES;
    return polkit.Result.NOT_HANDLED;
});
P
cat > /usr/local/bin/ask-login <<'P'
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
chmod 755 /usr/local/bin/ask-login
grep -qa EGL_MESA_device_software /usr/bin/niri && sed -i 's/EGL_MESA_device_software/EGL_SELL_vm_only_ignored/g' /usr/bin/niri
cat > /usr/share/wayland-sessions/trial.desktop <<'P'
[Desktop Entry]
Name=Trial
Exec=env LIBGL_ALWAYS_SOFTWARE=1 niri --session -c /etc/trial.kdl
Type=Application
P
cat > /etc/trial.kdl <<'P'
hotkey-overlay { skip-at-startup; }
layout { background-color "#1f4d3a"; }
spawn-at-startup "foot" "sh" "-c" "echo SESSION; id -un; loginctl show-session $XDG_SESSION_ID -p Id -p VTNr; exec bash"
P
systemctl daemon-reload
systemctl restart polkit
systemctl start sell-login-pam.socket
