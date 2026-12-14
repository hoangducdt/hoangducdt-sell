#!/usr/bin/env bash
# Write one colour-template result (5.83, services/Templates.qml):  template-write.sh <output>  < content
# The output is inside $HOME only (lib/templates.js resolveOutput checks it first; checked again here
# on the real path, symlinks followed). A file there that this script did not write last time (its md5
# is not the one recorded) is copied to ~/.local/state/hoangducdt/template-backups first, so a path
# that named one of the user's own files never loses it. Same content → nothing written.
set -euo pipefail
out="${1:?output}"
state="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt"
rec="$state/templates.md5"
home="$(realpath -m "$HOME")"
target="$(realpath -m -- "$out")"
case "$target" in
  "$home"/*) ;;
  *) echo "template: $out is outside the home folder" >&2; exit 2 ;;
esac
case "$target" in
  "$home"/.config/hoangducdt/*|"$state"/*) echo "template: $out is the shell's own file" >&2; exit 2 ;;
esac
work="$(mktemp -d)"; tmp=""
trap 'rm -rf "$work"; [ -z "$tmp" ] || rm -f -- "$tmp"' EXIT
cat > "$work/new"
mkdir -p "$state"
if [ -e "$target" ]; then
  [ -f "$target" ] || { echo "template: $out is not a regular file" >&2; exit 2; }
  cmp -s "$work/new" "$target" && exit 0
  cur="$(md5sum < "$target" | cut -d' ' -f1)"
  last="$(awk -F '\t' -v p="$target" '$2 == p { m = $1 } END { print m }' "$rec" 2>/dev/null || true)"
  if [ "$cur" != "$last" ]; then
    bdir="$state/template-backups"
    mkdir -p "$bdir"
    cp -p -- "$target" "$bdir/$(basename -- "$target").$(date +%Y%m%d-%H%M%S)"
  fi
fi
mkdir -p "$(dirname -- "$target")"
tmp="$(mktemp "$(dirname -- "$target")/.sell-template.XXXXXX")"
cat "$work/new" > "$tmp"
chmod 0644 "$tmp"
mv -f -- "$tmp" "$target"; tmp=""
new="$(md5sum < "$target" | cut -d' ' -f1)"
{ awk -F '\t' -v p="$target" '$2 != p' "$rec" 2>/dev/null || true; printf '%s\t%s\n' "$new" "$target"; } > "$work/rec"
cat "$work/rec" > "$rec"
