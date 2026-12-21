#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
export SELL_NESTED_DIR="${SELL_NESTED_DIR:-${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt-shots}"
D="$SELL_NESTED_DIR"
CITY="${SHOTS_CITY:-Đà Lạt}"
wall="${1:-}"
if [ -z "$wall" ]; then
  mkdir -p "$D"; wall="$D/wall.jpg"; python3 "$repo/scripts/gen-wallpaper.py" "$wall" >/dev/null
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
cat > "$D/bin/lsblk" <<'SH'
#!/bin/sh
case " $* " in *" -J "*|*" --json "*) echo '{"blockdevices": []}'; exit 0 ;; esac
exec /usr/bin/lsblk "$@"
SH
chmod +x "$D/bin/getent" "$D/bin/ddcutil" "$D/bin/lsblk"

share="$D/share"; rm -rf "$share" "$D/data"; mkdir -p "$share/applications" "$D/data"
for e in /usr/share/*; do [ "${e##*/}" = applications ] || ln -s "$e" "$share/${e##*/}"; done
while IFS='|' read -r id name icon; do
  printf '[Desktop Entry]\nType=Application\nName=%s\nIcon=%s\nExec=true\n' "$name" "$icon" > "$share/applications/$id.desktop"
done <<'APPS'
kitty|kitty|kitty
org.gnome.Nautilus|Files|org.gnome.Nautilus
firefox|Firefox|firefox
editor|Text Editor|accessories-text-editor
images|Image Viewer|image-viewer
music|Music|multimedia-audio-player
calculator|Calculator|accessories-calculator
monitor|System Monitor|utilities-system-monitor
settings|System Settings|preferences-system
APPS
export XDG_DATA_DIRS="$share" XDG_DATA_HOME="$D/data"

before=$(niri msg --json windows | jq '[.[]|select(.app_id=="niri")|.id]')
setsid -f "$repo/scripts/dev-nested.sh" >/dev/null 2>&1
ok=0
trap '[ "$ok" = 1 ] || { [ -z "${rec:-}" ] || kill "$rec" 2>/dev/null; "$repo/scripts/dev-nested.sh" --stop; }' EXIT
for _ in $(seq 30); do sleep 1; [ -s "$D/display" ] && break; done
sleep 4
id=$(niri msg --json windows | jq --argjson b "$before" '[.[]|select(.app_id=="niri")|.id|select(. as $i|$b|index($i)|not)][0]')
niri msg action fullscreen-window --id "$id"
eval "$("$repo/scripts/dev-nested.sh" --env)"
Q() { qs ipc -p "$repo/shell.qml" call "$@" >/dev/null; }
out=$(qs ipc -p "$repo/shell.qml" call wallpaper status | jq -r '.playback|keys[0]')

C="$D/config/hoangducdt/config.json"
w=$(jq -c --arg o "$out" '[.desktop.widgets[]? | select(.type!="visualiser")] | group_by(.screen)[0] // [] | map(.screen=$o)
    | map(if .type == "usage" then .options.rows = [["cpu"], ["net"]] | .options.metrics = ["cpu"] else . end)' "$C")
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
if [ "${SHOTS_GIF:-1}" = 1 ]; then
  wf-recorder -y -f "$D/demo.mp4" >/dev/null 2>&1 & rec=$!
  sleep 2
  Q launcher toggle; sleep 2.5; Q launcher toggle; sleep 1
  Q shell dashboard; sleep 2.5; Q shell toggle dashboard; sleep 1
  Q shell syspanel ""; sleep 2.5; Q shell toggle syspanel; sleep 1.5
  kill -INT "$rec"; wait "$rec" 2>/dev/null || true
  ffmpeg -y -loglevel error -i "$D/demo.mp4" \
    -vf "fps=12,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" \
    "$S/demo.gif"
fi
ok=1
echo "Xong: $S — xem lại từng ảnh trước khi commit; đóng niri lồng: cửa sổ \"niri\""
