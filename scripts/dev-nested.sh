#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
rt="${XDG_RUNTIME_DIR:?XDG_RUNTIME_DIR}"
rt="${rt%/hoangducdt-nested*}"
if [ "$rt" != "$XDG_RUNTIME_DIR" ]; then export XDG_RUNTIME_DIR="$rt"; unset DBUS_SESSION_BUS_ADDRESS; fi
cache="${XDG_CACHE_HOME:-$HOME/.cache}"
D="${SELL_NESTED_DIR:-${cache%/hoangducdt-nested/cache}/hoangducdt-nested}"
sfx=""; [ -z "${SELL_NESTED_DIR:-}" ] || sfx="-$(printf '%s' "$D" | md5sum | cut -c1-8)"
R="$rt/hoangducdt-nested$sfx"
UNIT="hoangducdt-nested$sfx.scope"
[ "${XDG_CONFIG_HOME:-}" != "$D/config" ] || unset XDG_CONFIG_HOME
[ "${XDG_STATE_HOME:-}" != "$D/state" ] || unset XDG_STATE_HOME
[ "${XDG_CACHE_HOME:-}" != "$D/cache" ] || unset XDG_CACHE_HOME

if [ "${1:-}" = --env ]; then
  sock=""; for f in "$R"/niri.*.sock; do if [ -e "$f" ]; then sock="$f"; break; fi; done
  printf 'export SELL_REPO=%q SELL_NESTED=%q SELL_NESTED_UNIT=%q XDG_RUNTIME_DIR=%q WAYLAND_DISPLAY=%q NIRI_SOCKET=%q\n' "$repo" "$D" "$UNIT" "$R" "$(cat "$D/display" 2>/dev/null)" "${sock:-$R/niri-not-running}"
  printf 'export DBUS_SESSION_BUS_ADDRESS=%q\n' "$(cat "$D/bus" 2>/dev/null || echo "unix:path=$R/nested-bus-not-running")"
  printf 'export PATH=%q:"$PATH"\n' "$D/bin"
  printf 'export DISPLAY= XDG_CONFIG_HOME=%q XDG_STATE_HOME=%q XDG_CACHE_HOME=%q SELL_TRASH_DIR=%q\n' "$D/config" "$D/state" "$D/cache" "$D/data/Trash"
  if [ -z "$sock" ] || [ ! -s "$D/display" ]; then
    printf 'echo "the nested session is not running: stopped here so nothing reaches the real one" >&2; exit 1\n'
  fi
  exit 0
fi
if [ "${1:-}" = --vinput ]; then
  shift
  eval "$("$0" --env)"
  size="$(niri msg -j outputs | jq -r '[.[].logical] | "\(map(.x + .width) | max) \(map(.y + .height) | max)"')"
  read -r w h <<< "$size"
  exec "$D/vinput" "$w" "$h" "$@"
fi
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
  if systemctl --user is-active --quiet "$UNIT"; then
    echo "Không dừng được $UNIT — thử: systemctl --user stop $UNIT (hoặc $0 --stop-all)" >&2; exit 1
  fi
  rm -f -- "$D/display" "$D/bus"
  for m in "$R/gvfs" "$R/doc"; do
    awk -v m="$m" '$2 == m { f = 1 } END { exit !f }' "${SELL_NESTED_MOUNTS:-/proc/self/mounts}" 2>/dev/null \
      && { fusermount3 -uz "$m" 2>/dev/null || fusermount -uz "$m" 2>/dev/null || true; }
  done
  rm -rf -- "$R" 2>/dev/null || true
  if [ "$1" = --wipe ]; then rm -rf -- "${D:?}"; echo "Đã xoá $D"
  elif [ -d "$D" ]; then echo "Bản sao config / state / cache giữ lại: $(du -sh -- "$D" 2>/dev/null | cut -f1) ở $D (xoá: $0 --wipe)"; fi
  exit 0
fi
command -v qs >/dev/null && command -v niri >/dev/null || { echo "Cần quickshell và niri" >&2; exit 1; }
if [ -z "${SELL_NESTED_SCOPED:-}" ]; then
  systemctl --user is-active --quiet "$UNIT" && { echo "Niri lồng đang chạy (dừng: $0 --stop)" >&2; exit 1; }
  systemctl --user reset-failed "$UNIT" 2>/dev/null || true
  SELL_NESTED_SCOPED=1 exec systemd-run --user --scope --quiet --collect --unit="$UNIT" "$0" "$@"
fi

rm -f -- "$D/display" "$D/bus"
if [ "${1:-}" = --fresh ] || [ ! -d "$D/config" ]; then
  rm -rf -- "${D:?}/config" "${D:?}/state" "${D:?}/cache"
  mkdir -p "$D/config/hoangducdt" "$D/state" "$D/cache/hoangducdt"
  src="${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt/config.json"
  if [ -f "$src" ]; then jq '.wallpaper.video.enabled = false' "$src" > "$D/config/hoangducdt/config.json"
  else echo '{}' > "$D/config/hoangducdt/config.json"; fi
  st="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt"
  if [ -d "$st" ]; then
    mkdir -p "$D/state/hoangducdt"
    big="$D/state/.big"; (cd "$st" && find -L . -type f -size +50M) > "$big"
    tar -C "$st" -chf - --exclude=./onedrive --exclude=./onedrive-backups --exclude=./gdrive --exclude=./gdrive-client-backup --exclude=./gdrive-probe -X "$big" . | tar -C "$D/state/hoangducdt" -xf -
    rm -f -- "$big"
  fi
  rm -f -- "$D/state/hoangducdt/ai.json"
  ca="${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt"
  for x in thumbs previews scheme-previews cursors wallcolors.json; do [ -e "$ca/$x" ] && cp -RL -- "$ca/$x" "$D/cache/hoangducdt/"; done
  cf="${XDG_CONFIG_HOME:-$HOME/.config}"
  [ -f "$cf/user-dirs.dirs" ] && cp -L -- "$cf/user-dirs.dirs" "$D/config/"
  [ -f "$cf/gtk-3.0/bookmarks" ] && mkdir -p "$D/config/gtk-3.0" && cp -L -- "$cf/gtk-3.0/bookmarks" "$D/config/gtk-3.0/"
fi

mkdir -p "$R" "$D/bin"; chmod 700 "$R"
rm -f -- "$R/hoangducdt-locked"
for s in pipewire-0 pipewire-0-manager pulse; do [ -e "$rt/$s" ] && ln -sfn "$rt/$s" "$R/$s"; done
cat > "$D/bin/systemctl" <<'SH'
#!/bin/sh
case "$1" in poweroff|reboot|suspend|hibernate|hybrid-sleep|suspend-then-hibernate|halt|kexec)
  echo "$(date +%T) systemctl $* (bị chặn trong niri lồng)" >> "$(dirname "$0")/../blocked.log"; exit 0;; esac
case " $* " in *" sell-"*)
  for w in "$@"; do case "$w" in start|stop|restart|try-restart|reload|reload-or-restart|enable|disable|reset-failed|kill|mask|unmask)
    echo "$(date +%T) systemctl $* (bị chặn trong niri lồng: dịch vụ ổ đám mây thật)" >> "$(dirname "$0")/../blocked.log"; exit 1;; esac; done;; esac
case " $* " in *" docker"*|*" containerd"*)
  for w in "$@"; do case "$w" in start|stop|restart|try-restart|reload|reload-or-restart|enable|disable|kill|mask|unmask)
    echo "$(date +%T) systemctl $* (bị chặn trong niri lồng: Docker thật)" >> "$(dirname "$0")/../blocked.log"; exit 1;; esac; done;; esac
exec /usr/bin/systemctl "$@"
SH
chmod +x "$D/bin/systemctl"
cat > "$D/bin/loginctl" <<'SH'
#!/bin/sh
case "$1" in enable-linger|disable-linger|poweroff|reboot|suspend|hibernate|terminate-*|kill-*)
  echo "$(date +%T) loginctl $* (bị chặn trong niri lồng: tài khoản thật)" >> "$(dirname "$0")/../blocked.log"; exit 1;; esac
exec /usr/bin/loginctl "$@"
SH
chmod +x "$D/bin/loginctl"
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
cat > "$D/bin/bluetoothctl" <<'SH'
#!/bin/sh
echo "$(date +%T) bluetoothctl $* (giả trong niri lồng: không đăng ký agent)" >> "$(dirname "$0")/../blocked.log"
exec cat > /dev/null
SH
cat > "$D/bin/gio" <<'SH'
#!/bin/sh
[ "$1" != trash ] || export XDG_DATA_HOME="$(cd "$(dirname "$0")/.." && pwd)/data"
exec /usr/bin/gio "$@"
SH
chmod +x "$D/bin/gio" "$D/bin/systemd-inhibit" "$D/bin/gdbus" "$D/bin/bluetoothctl"

"$repo/dev/vinput-build.sh" "$D" >/dev/null || echo "(không build được vinput)" >&2

cat > "$D/start.sh" <<SH
#!/bin/sh
echo "\$XDG_RUNTIME_DIR/\$WAYLAND_DISPLAY" > '$D/display'
echo "\$DBUS_SESSION_BUS_ADDRESS" > '$D/bus'
export WAYLAND_DISPLAY="\$XDG_RUNTIME_DIR/\$WAYLAND_DISPLAY" XDG_RUNTIME_DIR='$R' PATH='$D/bin':"\$PATH"
export SELL_NESTED=1 SELL_TRASH_DIR='$D/data/Trash'
export QT_IM_MODULE=compose
[ ! -S '$rt/pulse/native' ] || export PULSE_SERVER='unix:$rt/pulse/native'
${SELL_NESTED_SYSTEM_BUS:+export DBUS_SYSTEM_BUS_ADDRESS='$SELL_NESTED_SYSTEM_BUS'}
if command -v gnome-keyring-daemon >/dev/null 2>&1; then
  mkdir -p '$D/data' && printf 'nested' | XDG_DATA_HOME='$D/data' gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1
fi
set -- -p '$repo/shell.qml'
[ -z "\${SELL_NESTED_LOG_RULES:-}" ] || set -- "\$@" --log-rules "\$SELL_NESTED_LOG_RULES"
[ -n "\${SELL_NESTED_DEBUG:-}" ] && exec unshare --user --map-current-user --net --keep-caps sh -c 'ip link set lo up || exit 1; exec setpriv --ambient-caps -all --inh-caps -all qs "\$@"' sh "\$@" --debug "\$SELL_NESTED_DEBUG"
exec qs "\$@"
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
rc=0
XDG_RUNTIME_DIR="$R" WAYLAND_DISPLAY="$rt/${WAYLAND_DISPLAY:-wayland-1}" \
  XDG_CONFIG_HOME="$D/config" XDG_STATE_HOME="$D/state" XDG_CACHE_HOME="$D/cache" \
  dbus-run-session -- env -u NIRI_SOCKET niri -c "$D/niri.kdl" || rc=$?
systemctl --user stop "$UNIT" 2>/dev/null || true
exit $rc
