#!/usr/bin/env bash
# Safely rewrite an app config edited from Settings.
#   app-cfg-write.sh <kind> [--expect <md5>|none] [--path <file>]  < new-content
#     kind: claude | claudemd | starship | fish | kitty | gtk3 | gtk4 | vscode | vscodium | code-oss
#           | onedrive | onedrive-list (6.157.3.1: ~/.config/onedrive/config, its sync_list)
#           | steam-libs | steam-libs-config (6.157.10: Steam's libraryfolders.vdf, both copies)
#           | firefox-chrome | firefox-userjs (6.15.1: --path = <profile>/chrome/userChrome.css or
#             <profile>/user.js, the profile inside ~/.mozilla/firefox, ~/.config/mozilla/firefox,
#             ~/.zen or ~/.config/zen — anything else is refused)
#     --expect: write only if the file still is what the writer read (md5 of it, "none" = missing);
#     otherwise exit 3 and nothing written — the writer reads again (two writers never lose an edit).
# Only these files; symlinks are kept (the target is written in place). The new content is
# checked BEFORE it replaces the file (exit 2 + message when invalid); backup in
# ~/.local/state/hoangducdt/cfg-backups.
set -euo pipefail
kind="$1"; expect=""; path=""
shift
while [ $# -gt 0 ]; do
  case "$1" in
    --expect) expect="${2:-}"; shift 2 ;;
    --path)   path="${2:-}"; shift 2 ;;
    *) echo "tham số lạ: $1" >&2; exit 1 ;;
  esac
done
cfg="${XDG_CONFIG_HOME:-$HOME/.config}"
# 6.15.1: a browser profile file — only inside a profile root, only these two names, no ".." anywhere
browser_file() {
  local want="$1" p
  case "$path" in *"/../"*|*"/./"*|"") echo "đường dẫn không hợp lệ" >&2; exit 1 ;; esac
  p="$(realpath -m -s -- "$path")"   # (-s: the path as written — a userChrome.css symlinked into dotfiles is fine)
  case "$p" in
    "$HOME/.mozilla/firefox/"*|"$cfg/mozilla/firefox/"*|"$HOME/.zen/"*|"$cfg/zen/"*) ;;
    *) echo "không phải thư mục hồ sơ Firefox/Zen" >&2; exit 1 ;;
  esac
  case "$p" in */"$want") ;; *) echo "chỉ ghi $want" >&2; exit 1 ;; esac
  file="$p"
}
case "$kind" in
  claude)   file="$HOME/.claude/settings.json" ;;
  claudemd) file="$HOME/.claude/CLAUDE.md" ;;
  starship) file="${STARSHIP_CONFIG:-${XDG_CONFIG_HOME:-$HOME/.config}/starship.toml}" ;;
  fish)     file="${XDG_CONFIG_HOME:-$HOME/.config}/fish/config.fish" ;;
  kitty)    file="${XDG_CONFIG_HOME:-$HOME/.config}/kitty/kitty.conf" ;;
  gtk3)     file="${XDG_CONFIG_HOME:-$HOME/.config}/gtk-3.0/gtk.css" ;;
  gtk4)     file="${XDG_CONFIG_HOME:-$HOME/.config}/gtk-4.0/gtk.css" ;;
  vscode)   file="$cfg/Code/User/settings.json" ;;
  vscodium) file="$cfg/VSCodium/User/settings.json" ;;
  code-oss) file="$cfg/Code - OSS/User/settings.json" ;;
  onedrive)      file="$cfg/onedrive/config" ;;
  onedrive-list) file="$cfg/onedrive/sync_list" ;;
  steam-libs)        file="$HOME/.local/share/Steam/steamapps/libraryfolders.vdf" ;;   # (where Steam keeps it)
  steam-libs-config) file="$HOME/.local/share/Steam/config/libraryfolders.vdf" ;;
  firefox-chrome) browser_file "chrome/userChrome.css" ;;
  firefox-userjs) browser_file "user.js" ;;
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
  # the client's form: comments, blank lines, key = "value" (no quote / backslash inside)
  onedrive) ! grep -nvE '^[[:space:]]*(#.*)?$|^[[:space:]]*[a-z_]+[[:space:]]*=[[:space:]]*"[^"\\]*"[[:space:]]*$' "$new" > "$work/err" ;;
  # one path rule a line: no control characters
  onedrive-list) ! LC_ALL=C grep -n '[[:cntrl:]]' "$new" > "$work/err" ;;
  # Steam's KeyValues: quoted strings and braces only, the braces balanced, "libraryfolders" first
  steam-libs|steam-libs-config) need python3; python3 -c 'import re,sys
t=open(sys.argv[1],encoding="utf-8").read()
toks=re.findall(r"\"(?:[^\"\\]|\\.)*\"|[{}]|\S", t)
d=0
for x in toks:
    if x=="{": d+=1
    elif x=="}": d-=1
    elif not x.startswith("\""): sys.exit("not KeyValues: "+x)
    if d<0: sys.exit("unbalanced")
if d or not toks or toks[0].lower()!="\"libraryfolders\"": sys.exit("not a libraryfolders.vdf")' "$new" 2>"$work/err" ;;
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
