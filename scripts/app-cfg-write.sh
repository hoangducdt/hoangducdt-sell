#!/usr/bin/env bash
# Safely rewrite an app config edited from Settings.
#   app-cfg-write.sh <kind> [--expect <md5>|none]  < new-content
#     kind: claude | claudemd | starship | fish | kitty | gtk3 | gtk4
#     --expect: write only if the file still is what the writer read (md5 of it, "none" = missing);
#     otherwise exit 3 and nothing written — the writer reads again (two writers never lose an edit).
# Only these files; symlinks are kept (the target is written in place). The new content is
# checked BEFORE it replaces the file (exit 2 + message when invalid); backup in
# ~/.local/state/hoangducdt/cfg-backups.
set -euo pipefail
kind="$1"; expect=""
[ "${2:-}" = --expect ] && expect="${3:-}"
case "$kind" in
  claude)   file="$HOME/.claude/settings.json" ;;
  claudemd) file="$HOME/.claude/CLAUDE.md" ;;
  starship) file="${STARSHIP_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/starship.toml}" ;;
  fish)     file="${XDG_CONFIG_HOME:-$HOME/.config}/fish/config.fish" ;;
  kitty)    file="${XDG_CONFIG_HOME:-$HOME/.config}/kitty/kitty.conf" ;;
  gtk3)     file="${XDG_CONFIG_HOME:-$HOME/.config}/gtk-3.0/gtk.css" ;;
  gtk4)     file="${XDG_CONFIG_HOME:-$HOME/.config}/gtk-4.0/gtk.css" ;;
  *) echo "kind không hợp lệ" >&2; exit 1 ;;
esac
work="$(mktemp -d)"; tmp=""
# (the temp file beside the real one too: killed between mktemp and mv, none is left there — audit 5 R1#14)
trap 'rm -rf "$work"; [ -z "$tmp" ] || rm -f -- "$tmp"' EXIT
new="$work/new"
cat > "$new"
need() { command -v "$1" >/dev/null || { echo "thiếu $1 để kiểm tra cú pháp" >&2; exit 1; }; }
case "$kind" in
  claude)   need python3; python3 -c 'import json,sys; json.load(open(sys.argv[1]))' "$new" 2>"$work/err" ;;
  starship) need python3; python3 -c 'import sys
try: import tomllib
except ImportError: sys.exit(0)
tomllib.load(open(sys.argv[1],"rb"))' "$new" 2>"$work/err" ;;
  fish)     need fish; fish -n "$new" 2>"$work/err" ;;
  *)        true ;;
esac || { tail -3 "$work/err" >&2; exit 2; }
target="$(realpath -m "$file")"
mkdir -p "$(dirname "$target")"
bdir="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/cfg-backups"
mkdir -p "$bdir"
# one writer of this file at a time; the check and the write under the same lock
exec 9>"$bdir/.lock-$kind"
flock -w 10 9 || { echo "file đang được ghi" >&2; exit 4; }
if [ -n "$expect" ]; then
    if [ -f "$target" ]; then cur="$(md5sum < "$target" | cut -d' ' -f1)"; else cur=none; fi
    [ "$cur" = "$expect" ] || { echo "conflict: file đã đổi từ lúc đọc" >&2; exit 3; }
fi
backup=""
# (no file yet: nothing to back up — "ok" alone, not a path that doesn't exist: audit 6 R1#L6)
if [ -f "$target" ]; then backup="$bdir/$kind-$(date +%Y%m%d-%H%M%S)-$$"; cp -p "$target" "$backup"; fi
# keep the newest 30 backups of this file
ls -1t -- "$bdir/$kind-"* 2>/dev/null | tail -n +31 | while IFS= read -r old; do rm -f -- "$old"; done || true
# whole or not at all: a temp file beside the real one (symlinks kept, the mode too), renamed over
# it — killed half-way, the file is untouched (audit 4 R1#L5)
real="$(readlink -f -- "$target")"
tmp="$(mktemp "$(dirname "$real")/.$(basename "$real").XXXXXX")" || { echo "ghi lỗi — không tạo được tệp tạm" >&2; exit 1; }
if ! { cat "$new" > "$tmp" && { [ ! -e "$real" ] || chmod --reference="$real" -- "$tmp"; } && mv -f -- "$tmp" "$real"; }; then
    rm -f -- "$tmp"; echo "ghi lỗi — tệp giữ nguyên" >&2; exit 1
fi
echo "ok${backup:+ $backup}"
