#!/usr/bin/env bash
# Thử shell từ repo trong một niri lồng (cửa sổ), CÔ LẬP với phiên đang chạy:
#   - D-Bus phiên riêng (server thông báo, tray… không tranh với shell thật)
#   - config/state/cache riêng: chép từ bản thật lần đầu (hoặc --fresh); video nền tắt cho nhẹ
#   - runtime dir riêng (cờ khoá, socket mpv, IPC của qs) — chỉ nối sang PipeWire/Pulse thật
#   - `systemctl` giả: poweroff/reboot/suspend/hibernate chỉ ghi log, không tắt máy thật
# Không gọi link.sh, không đụng ~/.config/quickshell. Gọi IPC / chụp / chuột ảo:
#   eval "$(scripts/dev-nested.sh --env)"; qs ipc -p "$SELL_REPO/shell.qml" call shell state
#   grim "$SELL_NESTED/shot.png"; "$SELL_NESTED/vptr" W H m X Y c   (chuột ảo, chỉ vào niri lồng)
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
rt="${XDG_RUNTIME_DIR:?XDG_RUNTIME_DIR}"
D="${SELL_NESTED_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt-nested}"
R="$rt/hoangducdt-nested"   # its runtime dir: short (a unix socket path has ~108 chars) and apart from the session's

if [ "${1:-}" = --env ]; then
  printf 'export SELL_REPO=%q SELL_NESTED=%q XDG_RUNTIME_DIR=%q WAYLAND_DISPLAY=%q\n' "$repo" "$D" "$R" "$(cat "$D/display" 2>/dev/null)"
  exit 0
fi
command -v qs >/dev/null && command -v niri >/dev/null || { echo "Cần quickshell và niri" >&2; exit 1; }

if [ "${1:-}" = --fresh ] || [ ! -d "$D/config" ]; then
  rm -rf -- "${D:?}/config" "${D:?}/state" "${D:?}/cache"
  mkdir -p "$D/config/hoangducdt" "$D/state" "$D/cache/hoangducdt"
  src="${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt/config.json"
  if [ -f "$src" ]; then jq '.wallpaper.video.enabled = false' "$src" > "$D/config/hoangducdt/config.json"
  else echo '{}' > "$D/config/hoangducdt/config.json"; fi
  st="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt"
  [ -d "$st" ] && cp -rL -- "$st" "$D/state/"
  rm -f -- "$D/state/hoangducdt/ai.json"          # (lịch sử AI không cần cho thử giao diện)
  ca="${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt"
  for x in thumbs previews scheme-previews cursors wallcolors.json; do [ -e "$ca/$x" ] && cp -rL -- "$ca/$x" "$D/cache/hoangducdt/"; done
fi

mkdir -p "$R" "$D/bin"; chmod 700 "$R"
for s in pipewire-0 pipewire-0-manager pulse; do [ -e "$rt/$s" ] && ln -sfn "$rt/$s" "$R/$s"; done
cat > "$D/bin/systemctl" <<'SH'
#!/bin/sh
case "$1" in poweroff|reboot|suspend|hibernate|hybrid-sleep|suspend-then-hibernate|halt|kexec)
  echo "$(date +%T) systemctl $* (bị chặn trong niri lồng)" >> "$(dirname "$0")/../blocked.log"; exit 0;; esac
exec /usr/bin/systemctl "$@"
SH
chmod +x "$D/bin/systemctl"

# chuột ảo (chỉ nói với compositor trong WAYLAND_DISPLAY: niri lồng)
if [ ! -x "$D/vptr" ] || [ "$repo/dev/vptr.c" -nt "$D/vptr" ]; then
  if command -v gcc >/dev/null && command -v wayland-scanner >/dev/null; then
    x="$repo/dev/wlr-virtual-pointer-unstable-v1.xml"
    wayland-scanner client-header "$x" "$D/wlr-virtual-pointer-unstable-v1.h"
    wayland-scanner private-code "$x" "$D/wlr-virtual-pointer-unstable-v1.c"
    gcc -O1 -I"$D" -o "$D/vptr" "$repo/dev/vptr.c" "$D/wlr-virtual-pointer-unstable-v1.c" -lwayland-client || echo "(không build được vptr)" >&2
  fi
fi

# inside the nested niri: remember its socket, then qs with the private runtime dir
cat > "$D/start.sh" <<SH
#!/bin/sh
echo "\$XDG_RUNTIME_DIR/\$WAYLAND_DISPLAY" > '$D/display'
export WAYLAND_DISPLAY="\$XDG_RUNTIME_DIR/\$WAYLAND_DISPLAY" XDG_RUNTIME_DIR='$R' PATH='$D/bin':"\$PATH"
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
exec dbus-run-session -- env -u NIRI_SOCKET XDG_CONFIG_HOME="$D/config" XDG_STATE_HOME="$D/state" XDG_CACHE_HOME="$D/cache" \
  niri -c "$D/niri.kdl"
