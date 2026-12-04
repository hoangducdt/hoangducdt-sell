#!/usr/bin/env bash
# Chụp lại docs/screenshots/*.jpg (ảnh README) trong niri lồng (scripts/dev-nested.sh), không lộ
# thông tin cá nhân: tên hiển thị "Người dùng" (getent giả), tên màn "Monitor N" (ddcutil giả, chỉ
# đọc), thành phố thời tiết trung tính, không phát nhạc (tab Media không có bài hát thật).
#   scripts/readme-shots.sh [hình-nền]    (mặc định: ảnh thien-nhien đầu tiên ≥ 3000 px ngang)
# Cửa sổ niri lồng được phóng toàn màn trên màn đang focus của phiên thật: chạy khi màn đó là màn
# rộng nhất để ảnh có cùng tỉ lệ (ảnh hiện tại: 2560×1080 → thu về 1600 px).
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
export SELL_NESTED_DIR="${SELL_NESTED_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt-shots}"
D="$SELL_NESTED_DIR"
CITY="${SHOTS_CITY:-Đà Lạt}"
wall="${1:-}"
if [ -z "$wall" ]; then
  for f in "$HOME"/Pictures/Wallpapers/thien-nhien/*; do
    w=$(magick identify -format '%w' "$f" 2>/dev/null || echo 0); [ "$w" -ge 3000 ] && { wall="$f"; break; }
  done
fi
[ -f "$wall" ] || { echo "Không có hình nền: $wall" >&2; exit 1; }

mkdir -p "$D/bin"
cat > "$D/bin/getent" <<'SH'
#!/bin/sh
[ "$1" = passwd ] && { echo "user:x:1000:1000:Người dùng:/home/user:/bin/sh"; exit 0; }
exec /usr/bin/getent "$@"
SH
cat > "$D/bin/ddcutil" <<'SH'
#!/bin/sh
case "$1" in
  detect) /usr/bin/ddcutil "$@" | awk '/Monitor:/ { n++; sub(/Monitor:.*/, "Monitor:          GEN:Monitor " n ":") } { print }' ;;
  getvcp) exec /usr/bin/ddcutil "$@" ;;
  *) exit 0 ;;
esac
SH
# no removable drives in the pictures (a USB stick's label and size are this machine's — R2#16)
cat > "$D/bin/lsblk" <<'SH'
#!/bin/sh
case " $* " in *" -J "*|*" --json "*) echo '{"blockdevices": []}'; exit 0 ;; esac
exec /usr/bin/lsblk "$@"
SH
chmod +x "$D/bin/getent" "$D/bin/ddcutil" "$D/bin/lsblk"

before=$(niri msg --json windows | jq '[.[]|select(.app_id=="niri")|.id]')
setsid -f "$repo/scripts/dev-nested.sh" >/dev/null 2>&1
for _ in $(seq 30); do sleep 1; [ -s "$D/display" ] && break; done
sleep 4
id=$(niri msg --json windows | jq --argjson b "$before" '[.[]|select(.app_id=="niri")|.id|select(. as $i|$b|index($i)|not)][0]')
niri msg action fullscreen-window --id "$id"
eval "$("$repo/scripts/dev-nested.sh" --env)"
Q() { qs ipc -p "$repo/shell.qml" call "$@" >/dev/null; }
out=$(qs ipc -p "$repo/shell.qml" call wallpaper status | jq -r '.playback|keys[0]')

# config of the nested copy only (written by file: the IPC splits a JSON value with spaces)
C="$D/config/hoangducdt/config.json"
# (the Usage widget shows only "/": the other drives' labels and sizes are this machine's — R2#16)
w=$(jq -c --arg o "$out" '[.desktop.widgets[]? | select(.type!="visualiser")] | group_by(.screen)[0] // [] | map(.screen=$o)
    | map(if .type == "usage" then .options.rows |= (map(map(select((startswith("disk:") | not) or . == "disk:/")) | select(length > 0))) else . end)' "$C")
jq --argjson w "$w" --arg o "$out" --arg c "$CITY" '.desktop.widgets=$w | .desktop.widgetScreens=[$o] | .weather.city=$c' "$C" > "$C.tmp" && mv "$C.tmp" "$C"
Q wallpaper set "$wall"
sleep 10

S="$repo/docs/screenshots"
shot() { sleep 3; grim "$D/$1.png"; magick "$D/$1.png" -resize 1600x -strip -quality 80 "$S/$1.jpg"; }
shot desktop
Q shell dashboard; shot dashboard; Q shell toggle dashboard
Q shell syspanel ""; shot control-centre; Q shell toggle syspanel
Q shell settingsPage "Thanh trạng thái"; shot settings-bar
Q shell settingsPage "Dock & màn hình nền"; shot settings-dock
Q shell settingsPage "Giao diện"; shot settings-look
echo "Xong: $S — xem lại từng ảnh trước khi commit; đóng niri lồng: cửa sổ \"niri\""
