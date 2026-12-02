#!/usr/bin/env bash
# Tạo symlink ~/.config/quickshell/hoangducdt -> repo này để dùng `qs -c hoangducdt`,
# và chuyển dữ liệu cũ (~/.config/sell, ~/.local/state/sell, ~/.cache/sell) sang tên mới,
# để lại symlink ở tên cũ.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
name=hoangducdt
cfg="${XDG_CONFIG_HOME:-$HOME/.config}"
dest="$cfg/quickshell/$name"
mkdir -p "$(dirname "$dest")"
if [ -e "$dest" ] && [ ! -L "$dest" ]; then
  echo "Lỗi: $dest đã tồn tại và không phải symlink, không ghi đè." >&2
  exit 1
fi
ln -sfn "$repo" "$dest"
echo "OK: $dest -> $repo"
for base in "$cfg" "${XDG_STATE_HOME:-$HOME/.local/state}" "${XDG_CACHE_HOME:-$HOME/.cache}"; do
  old="$base/sell"; new="$base/$name"
  [ -d "$old" ] && [ ! -L "$old" ] || continue
  # the new dir may already exist (created empty by a shell started before this script)
  if [ -d "$new" ] && [ -z "$(ls -A "$new")" ]; then rmdir "$new"; fi
  if [ ! -e "$new" ]; then
    mv "$old" "$new" && ln -s "$name" "$old" && echo "Đã chuyển $old -> $new"
  else
    echo "Cảnh báo: cả $old và $new đều có dữ liệu — không tự gộp; chuyển tay những gì cần giữ." >&2
  fi
done
