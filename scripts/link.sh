#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=scripts/i18n.sh
. "$repo/scripts/i18n.sh"
name=hoangducdt
cfg="${XDG_CONFIG_HOME:-$HOME/.config}"
dest="$cfg/quickshell/$name"
mkdir -p "$(dirname "$dest")"
if [ -e "$dest" ] && [ ! -L "$dest" ]; then
  echo "$(t "Lỗi: %1 đã tồn tại và không phải symlink, không ghi đè." "$dest")" >&2
  exit 1
fi
ln -sfn "$repo" "$dest"
echo "OK: $dest -> $repo"
"$repo/scripts/desktop-entries.sh" || echo "$(t "Cảnh báo: không tạo được mục ứng dụng của shell")" >&2
"$repo/scripts/browser-link.sh" || echo "$(t "Cảnh báo: chưa nối được trình tải xuống với trình duyệt")" >&2
for base in "$cfg" "${XDG_STATE_HOME:-$HOME/.local/state}" "${XDG_CACHE_HOME:-$HOME/.cache}"; do
  old="$base/sell"; new="$base/$name"
  [ -d "$old" ] && [ ! -L "$old" ] || continue
  if [ -d "$new" ] && [ -z "$(ls -A "$new")" ]; then rmdir "$new"; fi
  if [ ! -e "$new" ]; then
    mv "$old" "$new" && ln -s "$name" "$old" && echo "$(t "Đã chuyển %1 -> %2" "$old" "$new")"
  else
    echo "$(t "Cảnh báo: cả %1 và %2 đều có dữ liệu — không tự gộp; chuyển tay những gì cần giữ." "$old" "$new")" >&2
  fi
done
