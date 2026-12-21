#!/usr/bin/env bash
# Lướt mọi trang Settings qua IPC (mỗi trang <giây>), rồi đếm cảnh báo QML mới trong log shell.
#   dev/settings-cycle.sh <log của shell> [giây=2] [vòng=1] [close]
# close: mở từng trang rồi đóng Settings sau 0,1–0,9 s ngẫu nhiên (đóng giữa lúc trang còn dựng — audit
# 6.160.8 P5-4); chỉ thấy lỗi khi cache QML còn trống: niri lồng vừa `--wipe` rồi chạy lại.
# Ví dụ: dev/settings-cycle.sh <scratchpad>/real.log 2 2
# In: số dòng "invalid context" / WARN mới, và các dòng đó (gọn). Audit 6 R1#L1.
# Chỉ IPC; với niri lồng: eval "$(scripts/dev-nested.sh --env)" rồi đặt QS_IPC="-p $SELL_REPO/shell.qml".
set -u
log=${1:?log của shell}; wait=${2:-2}; rounds=${3:-1}; mode=${4:-}
here=$(cd "$(dirname "$0")/.." && pwd)
ipc() { if [ -n "${QS_IPC:-}" ]; then read -ra a <<<"$QS_IPC"; qs ipc "${a[@]}" call "$@"; else qs -c hoangducdt ipc call "$@"; fi >/dev/null 2>&1; }
mapfile -t pages < <(grep -oE '\{ label: "[^"]+"' "$here/modules/settings/SettingsWindow.qml" | sed -E 's/.*"([^"]+)"/\1/')
[ ${#pages[@]} -gt 0 ] || { echo "không đọc được danh sách trang" >&2; exit 1; }
start=$(wc -l < "$log")
for _ in $(seq "$rounds"); do
    for p in "${pages[@]}"; do
        ipc shell settingsPage "$p"
        if [ "$mode" = close ]; then sleep "0.$((RANDOM % 9 + 1))"; ipc shell settings; sleep 0.3; else sleep "$wait"; fi
    done
done
[ "$mode" = close ] || ipc shell settings   # (close: already closed)
sleep 1
new=$(tail -n +"$((start + 1))" "$log")
printf 'trang\t%s\nvòng\t%s\ninvalid_context\t%s\nwarn\t%s\n' "${#pages[@]}" "$rounds" \
    "$(grep -c 'invalid context' <<<"$new")" "$(grep -ciE 'WARN|ERROR' <<<"$new")"
grep -iE 'invalid context|WARN|ERROR' <<<"$new" | cut -c1-200 | sort | uniq -c | sort -rn | head -20
