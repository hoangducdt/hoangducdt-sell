#!/usr/bin/env bash
# Write one colour-template result (5.83, services/Templates.qml):  template-write.sh <output>  < content
# The output is inside $HOME only (lib/templates.js resolveOutput checks it first; checked again here
# on the real path, symlinks followed). A file there that this script did not write last time (its md5
# is not the one recorded) is copied to ~/.local/state/hoangducdt/template-backups first, so a path
# that named one of the user's own files never loses it (30 backups a name at most). Same content →
# nothing written; the file keeps its mode.
#   template-write.sh --prune [output…]   the outputs written before that are not named go away again
#   (templates off, a template deleted: services/Templates.qml; the shell removed: install.sh
#   --uninstall) — only when unchanged since written (md5 recorded); one the user edited stays
#   theirs. Its record is dropped either way (audit 7 R4#F2).
set -euo pipefail
state="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt"
rec="$state/templates.md5"
home="$(realpath -m "$HOME")"
if [ "${1:-}" = --prune ]; then
  shift
  [ -f "$rec" ] || exit 0
  declare -A keep=()
  for k in "$@"; do keep["$(realpath -m -- "$k")"]=1; done
  left="$(mktemp)"; trap 'rm -f "$left"' EXIT
  while IFS=$'\t' read -r sum p; do
    [ -n "$p" ] || continue
    if [ -n "${keep[$p]:-}" ]; then printf '%s\t%s\n' "$sum" "$p" >> "$left"; continue; fi
    case "$p" in "$home"/*) ;; *) continue ;; esac
    if [ -f "$p" ] && [ ! -L "$p" ] && [ "$(md5sum < "$p" | cut -d' ' -f1)" = "$sum" ]; then rm -f -- "$p"; fi
  done < "$rec"
  cat "$left" > "$rec"
  exit 0
fi
out="${1:?output}"
target="$(realpath -m -- "$out")"
case "$target" in
  "$home"/*) ;;
  *) echo "template: $out is outside the home folder" >&2; exit 2 ;;
esac
# (the shell's own folders as they really are: ~/.config/hoangducdt may be a link into ~/dotfiles —
# audit 7 R1#L1)
own="$(realpath -m "${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt")" ownst="$(realpath -m "$state")"
case "$target" in
  "$home"/.config/hoangducdt/*|"$state"/*|"$own"/*|"$ownst"/*) echo "template: $out is the shell's own file" >&2; exit 2 ;;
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
    base="$(basename -- "$target")"
    cp -p -- "$target" "$bdir/$base.$(date +%Y%m%d-%H%M%S)"
    # the newest 30 of this name kept (timestamped names sort in time order)
    # (only this name's: "a.conf" never takes "a.conf.local"'s)
    shopt -s nullglob; olds=("$bdir/$base".[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]); shopt -u nullglob
    n=$(( ${#olds[@]} - 30 ))
    [ "$n" -le 0 ] || rm -f -- "${olds[@]:0:$n}"
  fi
fi
mkdir -p "$(dirname -- "$target")"
tmp="$(mktemp "$(dirname -- "$target")/.sell-template.XXXXXX")"
cat "$work/new" > "$tmp"
# (the mode of the file it replaces — a 0600 file stays 0600; a new one 0644)
if [ -f "$target" ]; then chmod --reference="$target" "$tmp"; else chmod 0644 "$tmp"; fi
mv -f -- "$tmp" "$target"; tmp=""
new="$(md5sum < "$target" | cut -d' ' -f1)"
{ awk -F '\t' -v p="$target" '$2 != p' "$rec" 2>/dev/null || true; printf '%s\t%s\n' "$new" "$target"; } > "$work/rec"
cat "$work/rec" > "$rec"
