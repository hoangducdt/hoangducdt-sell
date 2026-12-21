#!/usr/bin/env bash
set -euo pipefail
file="$1"; expect=""
[ "${2:-}" = --expect ] && expect="${3:-}"
cfgdir="${XDG_CONFIG_HOME:-$HOME/.config}/niri"
abs="$(realpath -s "$file")"
case "$abs" in "$cfgdir"/*) ;; *) echo "không phải file trong $cfgdir" >&2; exit 1 ;; esac
target="$(realpath "$file")"
[ -f "$target" ] || { echo "không thấy $target" >&2; exit 1; }
command -v niri >/dev/null || { echo "không có lệnh niri để kiểm tra" >&2; exit 1; }
work="$(mktemp -d)"; tmp=""
trap 'rm -rf "$work"; [ -z "$tmp" ] || rm -f -- "$tmp"' EXIT
cat > "$work/new"
bdir="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/niri-backups"
mkdir -p "$bdir"
exec 9>"$bdir/.lock"
flock -w "${NIRI_CFG_LOCK_WAIT:-10}" 9 || { echo "file đang được ghi" >&2; exit 4; }
if [ -n "$expect" ]; then
    [ "$(md5sum < "$target" | cut -d' ' -f1)" = "$expect" ] || { echo "conflict: file đã đổi từ lúc đọc" >&2; exit 3; }
fi
cp -RL "$cfgdir" "$work/cfg" 2>/dev/null || true
[ -f "$work/cfg/config.kdl" ] || [ "${abs#"$cfgdir"/}" = config.kdl ] || { echo "không đọc được $cfgdir/config.kdl" >&2; exit 1; }
cp "$work/new" "$work/cfg/${abs#"$cfgdir"/}"
if ! out=$(niri validate -c "$work/cfg/config.kdl" 2>&1); then
    echo "$out" | grep -viE "^\s*$|DEBUG" | tail -3 >&2
    exit 2
fi
backup="$bdir/$(basename "$target")-$(date +%Y%m%d-%H%M%S)-$$"
cp -p "$target" "$backup"
ls -1t -- "$bdir/$(basename "$target")-"* 2>/dev/null | tail -n +31 | while IFS= read -r old; do rm -f -- "$old"; done || true
real="$(readlink -f -- "$target")"
tmp="$(mktemp "$(dirname "$real")/.$(basename "$real").XXXXXX")" || { echo "ghi lỗi — không tạo được tệp tạm" >&2; exit 1; }
if ! { cat "$work/new" > "$tmp" && chmod --reference="$real" -- "$tmp" && mv -f -- "$tmp" "$real"; }; then
    rm -f -- "$tmp"; echo "ghi lỗi — tệp giữ nguyên" >&2; exit 1
fi
echo "ok $backup"
