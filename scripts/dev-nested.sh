#!/usr/bin/env bash
# Thử shell từ repo trong một niri lồng (cửa sổ), CÔ LẬP với phiên đang chạy:
#   - D-Bus phiên riêng (server thông báo, tray… không tranh với shell thật)
#   - config/state/cache riêng: chép từ bản thật lần đầu (hoặc --fresh); video nền tắt cho nhẹ
#   - runtime dir riêng (cờ khoá, socket mpv, IPC của qs) — chỉ nối sang PipeWire/Pulse thật
#   - `systemctl` giả: poweroff/reboot/suspend/hibernate chỉ ghi log, không tắt máy thật;
#     `systemd-inhibit`, `gdbus --system … login1` giả: không giữ / nghe logind của máy thật
# Không gọi link.sh, không đụng ~/.config/quickshell. Gọi IPC / chụp / chuột ảo:
#   eval "$(scripts/dev-nested.sh --env)"; qs ipc -p "$SELL_REPO/shell.qml" call shell state
#   grim "$SELL_NESTED/shot.png"; "$SELL_NESTED/vinput" W H m X Y c t "chữ" k ctrl+a   (chuột + phím ảo, chỉ vào niri lồng)
# Bus hệ thống giả (vd UPower giả của dev/upower-mock.py): SELL_NESTED_SYSTEM_BUS=unix:path=… (chỉ shell lồng dùng)
# Tắt hẳn (niri lồng, D-Bus lồng và mọi portal nó gọi lên — chạy trong scope systemd riêng):
#   scripts/dev-nested.sh --stop
#   scripts/dev-nested.sh --wipe       (--stop, then removes its copies of config / state / cache)
#   scripts/dev-nested.sh --stop-all   (mọi niri lồng, kể cả cái mà thư mục đã bị xoá)
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
rt="${XDG_RUNTIME_DIR:?XDG_RUNTIME_DIR}"
rt="${rt%/hoangducdt-nested*}"   # (run from a shell that already ran `eval "$(… --env)"` — audit 5 R3#15)
# (and its systemctl --user too: with the nested runtime dir / bus it never reached the user manager, so
# `--stop` from such a shell left the nested niri running without its socket — 2026-12-17)
if [ "$rt" != "$XDG_RUNTIME_DIR" ]; then export XDG_RUNTIME_DIR="$rt"; unset DBUS_SESSION_BUS_ADDRESS; fi
D="${SELL_NESTED_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt-nested}"
# another SELL_NESTED_DIR: its own runtime dir and scope too — with the same ones, `--stop` of one nested
# niri stopped another's (two sessions at once — audit 6 R1#M3); the default keeps its names
sfx=""; [ -z "${SELL_NESTED_DIR:-}" ] || sfx="-$(printf '%s' "$D" | md5sum | cut -c1-8)"
R="$rt/hoangducdt-nested$sfx"   # its runtime dir: short (a unix socket path has ~108 chars) and apart from the session's
UNIT="hoangducdt-nested$sfx.scope"

if [ "${1:-}" = --env ]; then
  # NIRI_SOCKET too: left as it was, `niri msg` reached the real session's niri
  sock=""; for f in "$R"/niri.*.sock; do if [ -e "$f" ]; then sock="$f"; break; fi; done
  printf 'export SELL_REPO=%q SELL_NESTED=%q SELL_NESTED_UNIT=%q XDG_RUNTIME_DIR=%q WAYLAND_DISPLAY=%q NIRI_SOCKET=%q\n' "$repo" "$D" "$UNIT" "$R" "$(cat "$D/display" 2>/dev/null)" "${sock:-$R/niri-not-running}"
  # its own session bus too: left as it was, notify-send / gdbus reached the real session (2026-12-16)
  printf 'export DBUS_SESSION_BUS_ADDRESS=%q\n' "$(cat "$D/bus" 2>/dev/null || echo "unix:path=$R/nested-bus-not-running")"
  exit 0
fi
# every nested scope, its folder gone or not (a scope is named by a hash of its folder: one whose
# folder was removed could not be named any more — audit 10 R3#9)
if [ "${1:-}" = --stop-all ]; then
  rc=0
  while read -r u _; do
    case "$u" in hoangducdt-nested*.scope) ;; *) continue ;; esac
    systemctl --user stop "$u" 2>/dev/null
    if systemctl --user is-active --quiet "$u"; then echo "Không dừng được $u" >&2; rc=1; else echo "Đã dừng $u"; fi
  done < <(systemctl --user list-units --type=scope --all --plain --no-legend 'hoangducdt-nested*' 2>/dev/null)
  exit "$rc"
fi
if [ "${1:-}" = --stop ] || [ "${1:-}" = --wipe ]; then
  systemctl --user stop "$UNIT" 2>/dev/null || true
  # (a stop that did not take — another user manager, a bus it could not reach — said, its files kept
  # for the next try: before, the scope lived on with its D-Bus and portals and --stop said 0 — R3#9)
  if systemctl --user is-active --quiet "$UNIT"; then
    echo "Không dừng được $UNIT — thử: systemctl --user stop $UNIT (hoặc $0 --stop-all)" >&2; exit 1
  fi
  # (its runtime dir — sockets, logs — and the display file a next start waits for: audit 5 R5#5, R1#7)
  # (the FUSE mounts its gvfs / document portal made there stay mounted once their daemons are gone)
  rm -f -- "$D/display" "$D/bus"
  # (read from the mount table: the scope just stopped killed gvfsd-fuse, so its mount answers ENOTCONN and
  # `mountpoint -q` says "not a mount point" — audit 10 R3#5. SELL_NESTED_MOUNTS: a test's table.)
  for m in "$R/gvfs" "$R/doc"; do
    awk -v m="$m" '$2 == m { f = 1 } END { exit !f }' "${SELL_NESTED_MOUNTS:-/proc/self/mounts}" 2>/dev/null \
      && { fusermount3 -uz "$m" 2>/dev/null || fusermount -uz "$m" 2>/dev/null || true; }
  done
  rm -rf -- "$R" 2>/dev/null || true
  # (its copies of config / state / cache stay for the next start: said, with how to remove them — R4#2)
  if [ "$1" = --wipe ]; then rm -rf -- "${D:?}"; echo "Đã xoá $D"
  elif [ -d "$D" ]; then echo "Bản sao config / state / cache giữ lại: $(du -sh -- "$D" 2>/dev/null | cut -f1) ở $D (xoá: $0 --wipe)"; fi
  exit 0
fi
command -v qs >/dev/null && command -v niri >/dev/null || { echo "Cần quickshell và niri" >&2; exit 1; }
# everything it starts in one systemd scope: --stop (or niri closing) ends it all — portals that
# D-Bus started used to outlive it, ~8 processes a run (audit 4 R3#L3, R5#P5)
if [ -z "${SELL_NESTED_SCOPED:-}" ]; then
  systemctl --user is-active --quiet "$UNIT" && { echo "Niri lồng đang chạy (dừng: $0 --stop)" >&2; exit 1; }
  systemctl --user reset-failed "$UNIT" 2>/dev/null || true
  SELL_NESTED_SCOPED=1 exec systemd-run --user --scope --quiet --collect --unit="$UNIT" "$0" "$@"
fi

rm -f -- "$D/display" "$D/bus"   # (written again once this niri is up: a waiting caller sees the new one)
if [ "${1:-}" = --fresh ] || [ ! -d "$D/config" ]; then
  rm -rf -- "${D:?}/config" "${D:?}/state" "${D:?}/cache"
  mkdir -p "$D/config/hoangducdt" "$D/state" "$D/cache/hoangducdt"
  src="${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt/config.json"
  if [ -f "$src" ]; then jq '.wallpaper.video.enabled = false' "$src" > "$D/config/hoangducdt/config.json"
  else echo '{}' > "$D/config/hoangducdt/config.json"; fi
  st="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt"
  # (not the drives' state — refresh tokens, databases and file contents —, their backups, Google's own-app
  # file and probe token (audit 6.160.8 R3-H6), nor any file over
  # 50 MB: the whole folder was copied, 30 GB on the machine measured — audit 11 R4#2 / R5#2)
  if [ -d "$st" ]; then
    mkdir -p "$D/state/hoangducdt"
    big="$D/state/.big"; (cd "$st" && find -L . -type f -size +50M) > "$big"
    tar -C "$st" -chf - --exclude=./onedrive --exclude=./onedrive-backups --exclude=./gdrive --exclude=./gdrive-client-backup --exclude=./gdrive-probe -X "$big" . | tar -C "$D/state/hoangducdt" -xf -
    rm -f -- "$big"
  fi
  rm -f -- "$D/state/hoangducdt/ai.json"          # (lịch sử AI không cần cho thử giao diện)
  ca="${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt"
  for x in thumbs previews scheme-previews cursors wallcolors.json; do [ -e "$ca/$x" ] && cp -RL -- "$ca/$x" "$D/cache/hoangducdt/"; done
  # thư mục người dùng + bookmark GTK (6.49: thư mục trong launcher) — bản sao, không liên kết
  cf="${XDG_CONFIG_HOME:-$HOME/.config}"
  [ -f "$cf/user-dirs.dirs" ] && cp -L -- "$cf/user-dirs.dirs" "$D/config/"
  [ -f "$cf/gtk-3.0/bookmarks" ] && mkdir -p "$D/config/gtk-3.0" && cp -L -- "$cf/gtk-3.0/bookmarks" "$D/config/gtk-3.0/"
fi

mkdir -p "$R" "$D/bin"; chmod 700 "$R"
rm -f -- "$R/hoangducdt-locked"   # (left locked by an earlier run: it opened on the lock screen — audit 4 R3#L3)
for s in pipewire-0 pipewire-0-manager pulse; do [ -e "$rt/$s" ] && ln -sfn "$rt/$s" "$R/$s"; done
cat > "$D/bin/systemctl" <<'SH'
#!/bin/sh
case "$1" in poweroff|reboot|suspend|hibernate|hybrid-sleep|suspend-then-hibernate|halt|kexec)
  echo "$(date +%T) systemctl $* (bị chặn trong niri lồng)" >> "$(dirname "$0")/../blocked.log"; exit 0;; esac
# the drives' services are the real session's (one user manager): never started, stopped or changed from
# here — audit 6.160.8 N7
case " $* " in *" sell-"*)
  for w in "$@"; do case "$w" in start|stop|restart|try-restart|reload|reload-or-restart|enable|disable|reset-failed|kill|mask|unmask)
    echo "$(date +%T) systemctl $* (bị chặn trong niri lồng: dịch vụ ổ đám mây thật)" >> "$(dirname "$0")/../blocked.log"; exit 1;; esac; done;; esac
exec /usr/bin/systemctl "$@"
SH
chmod +x "$D/bin/systemctl"
# the real machine's logind is not the nested shell's: no sleep inhibitor held on it, no lock /
# sleep signals of the real session followed (the nested shell locked with it, delayed real sleep)
cat > "$D/bin/systemd-inhibit" <<'SH'
#!/bin/sh
while [ $# -gt 0 ]; do case "$1" in --*) shift ;; *) break ;; esac; done
exec "$@"
SH
cat > "$D/bin/gdbus" <<'SH'
#!/bin/sh
case " $* " in *" --system "*login1*)
  case "$1" in monitor) exec sleep infinity ;; *) echo "login1: not in the nested session" >&2; exit 1 ;; esac ;; esac
exec /usr/bin/gdbus "$@"
SH
# BlueZ is the real machine's (system bus): the nested shell's pairing agent (services/BtAgent.qml) would become
# its default agent — a pairing on the real machine asked the nested shell (audit 11 R3#9). It reads the
# agent's commands and registers nothing.
cat > "$D/bin/bluetoothctl" <<'SH'
#!/bin/sh
echo "$(date +%T) bluetoothctl $* (giả trong niri lồng: không đăng ký agent)" >> "$(dirname "$0")/../blocked.log"
exec cat > /dev/null
SH
chmod +x "$D/bin/systemd-inhibit" "$D/bin/gdbus" "$D/bin/bluetoothctl"

# chuột + phím ảo (chỉ nói với compositor trong WAYLAND_DISPLAY: niri lồng); cách dùng ở đầu dev/vinput.c
"$repo/dev/vinput-build.sh" "$D" >/dev/null || echo "(không build được vinput)" >&2

# inside the nested niri: remember its socket, then qs with the private runtime dir
cat > "$D/start.sh" <<SH
#!/bin/sh
echo "\$XDG_RUNTIME_DIR/\$WAYLAND_DISPLAY" > '$D/display'
echo "\$DBUS_SESSION_BUS_ADDRESS" > '$D/bus'
export WAYLAND_DISPLAY="\$XDG_RUNTIME_DIR/\$WAYLAND_DISPLAY" XDG_RUNTIME_DIR='$R' PATH='$D/bin':"\$PATH"
# (the drives' daemon is built into the real ~/.local/bin: refused from here — audit 6.160.8 N7)
export SELL_NESTED=1
# no input method of the session here (its bus is not this one): with one named but absent, a focused text
# field woke qs ~100 times a second (audit 11 R5#3)
export QT_IM_MODULE=compose
${SELL_NESTED_SYSTEM_BUS:+export DBUS_SYSTEM_BUS_ADDRESS='$SELL_NESTED_SYSTEM_BUS'}
# a keyring of its own, unlocked (the shell's secret-tool: AI keys, the clipboard key): else D-Bus
# activation starts gnome-keyring on the REAL ~/.local/share/keyrings — locked, an unlock prompt
if command -v gnome-keyring-daemon >/dev/null 2>&1; then
  mkdir -p '$D/data' && printf 'nested' | XDG_DATA_HOME='$D/data' gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1
fi
# SELL_NESTED_LOG_RULES (dev/frame-log.sh nested): Qt logging rules for this shell only
[ -n "\${SELL_NESTED_LOG_RULES:-}" ] && exec qs -p '$repo/shell.qml' --log-rules "\$SELL_NESTED_LOG_RULES"
exec qs -p '$repo/shell.qml'
SH
chmod +x "$D/start.sh"
cat > "$D/niri.kdl" <<EOF2
input {
    keyboard {
        xkb {
            layout "us"
        }
    }
}
prefer-no-csd
hotkey-overlay {
    skip-at-startup
}
layer-rule {
    match namespace="^sell-backdrop\$"
    place-within-backdrop true
}
spawn-at-startup "$D/start.sh"
EOF2
niri validate -c "$D/niri.kdl" >/dev/null 2>&1 || { niri validate -c "$D/niri.kdl"; exit 1; }
# the nested D-Bus and what it starts (portals…) get the private runtime dir: the document portal
# mounted over the real session's and made it fail (audit 4 R3#L3); niri reaches the real
# compositor by the absolute path of its socket. The private config/state/cache go to the bus too:
# dconf-service it activates writes gsettings under its own XDG_CONFIG_HOME — the real ~/.config/dconf
# before (a nested shell's icon / cursor change reached the real desktop, 2026-12-18)
rc=0
XDG_RUNTIME_DIR="$R" WAYLAND_DISPLAY="$rt/${WAYLAND_DISPLAY:-wayland-1}" \
  XDG_CONFIG_HOME="$D/config" XDG_STATE_HOME="$D/state" XDG_CACHE_HOME="$D/cache" \
  dbus-run-session -- env -u NIRI_SOCKET niri -c "$D/niri.kdl" || rc=$?
systemctl --user stop "$UNIT" 2>/dev/null || true   # (what D-Bus started outlives dbus-run-session)
exit $rc
