#!/usr/bin/env bash
# Safely rewrite one niri config file (used by Settings).
#   niri-cfg-write.sh <file> [--expect <md5>]  < new-content
# - --expect: write only if the file still is what the writer read (md5 of it); else exit 3 and
#   nothing written — the writer reads again (an edit made meanwhile elsewhere is never lost)
# - one writer at a time: the lock is held from before the copy is validated until the write
# - only files inside the niri config dir (symlinks resolved: the dotfiles target is written,
#   the symlink itself is kept)
# - validated BEFORE writing, on an isolated copy of the whole config (niri never sees a broken
#   file); exit 2 + niri's message when invalid
# - backup to ~/.local/state/hoangducdt/niri-backups/<name>-<time>
set -euo pipefail
file="$1"; expect=""
[ "${2:-}" = --expect ] && expect="${3:-}"
cfgdir="${XDG_CONFIG_HOME:-$HOME/.config}/niri"
abs="$(realpath -s "$file")"
case "$abs" in "$cfgdir"/*) ;; *) echo "không phải file trong $cfgdir" >&2; exit 1 ;; esac
target="$(realpath "$file")"
[ -f "$target" ] || { echo "không thấy $target" >&2; exit 1; }
command -v niri >/dev/null || { echo "không có lệnh niri để kiểm tra" >&2; exit 1; }
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
cat > "$work/new"
bdir="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/niri-backups"
mkdir -p "$bdir"
# one writer of a niri file at a time (Settings pages, the shell's fragments, install.sh): taken
# before the config is copied and validated, so the check and the write see the same files
exec 9>"$bdir/.lock"
flock -w "${NIRI_CFG_LOCK_WAIT:-10}" 9 || { echo "file đang được ghi" >&2; exit 4; }
if [ -n "$expect" ]; then
    [ "$(md5sum < "$target" | cut -d' ' -f1)" = "$expect" ] || { echo "conflict: file đã đổi từ lúc đọc" >&2; exit 3; }
fi
# (links followed; a broken one somewhere in the dir is skipped — cp goes on with the rest — and
# the validate below is what decides: an include that is really missing fails it)
cp -rL "$cfgdir" "$work/cfg" 2>/dev/null || true
[ -f "$work/cfg/config.kdl" ] || [ "${abs#"$cfgdir"/}" = config.kdl ] || { echo "không đọc được $cfgdir/config.kdl" >&2; exit 1; }
cp "$work/new" "$work/cfg/${abs#"$cfgdir"/}"
if ! out=$(niri validate -c "$work/cfg/config.kdl" 2>&1); then
    echo "$out" | grep -viE "^\s*$|DEBUG" | tail -3 >&2
    exit 2
fi
backup="$bdir/$(basename "$target")-$(date +%Y%m%d-%H%M%S)-$$"
cp -p "$target" "$backup"
# keep the newest 30 backups of this file
ls -1t -- "$bdir/$(basename "$target")-"* 2>/dev/null | tail -n +31 | while IFS= read -r old; do rm -f -- "$old"; done || true
# in place: keeps the inode, owner and the symlink; a write cut short (disk full, killed) puts the
# backup back
cat "$work/new" > "$target" || { cp -- "$backup" "$target"; echo "ghi lỗi — đã trả lại bản cũ" >&2; exit 1; }
echo "ok $backup"
