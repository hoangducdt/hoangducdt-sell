#!/usr/bin/env bash
set -euo pipefail
state="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt"
rec="$state/templates.md5"
home="$(realpath -m "$HOME")"
lock() { mkdir -p "$state" && exec 9>>"$state/templates.lock" && { ! command -v flock >/dev/null || flock 9; }; }
if [ "${1:-}" = --prune ]; then
  shift
  lock
  [ -f "$rec" ] || exit 0
  declare -A keep=()
  for k in "$@"; do keep["$(realpath -m -- "$k")"]=1; done
  left="$(mktemp "$state/.templates.md5.XXXXXX")"; trap 'rm -f "$left"' EXIT
  while IFS=$'\t' read -r sum p; do
    [ -n "$p" ] || continue
    if [ -n "${keep[$p]:-}" ]; then printf '%s\t%s\n' "$sum" "$p" >> "$left"; continue; fi
    case "$p" in "$home"/*) ;; *) continue ;; esac
    if [ -f "$p" ] && [ ! -L "$p" ] && [ "$(md5sum < "$p" | cut -d' ' -f1)" = "$sum" ]; then rm -f -- "$p"; fi
  done < "$rec"
  mv -f -- "$left" "$rec"
  exit 0
fi
out="${1:?output}"
target="$(realpath -m -- "$out")"
case "$target" in
  "$home"/*) ;;
  *) echo "template: $out is outside the home folder" >&2; exit 2 ;;
esac
own="$(realpath -m "${XDG_CONFIG_HOME:-$HOME/.config}/hoangducdt")" ownst="$(realpath -m "$state")"
case "$target" in
  "$home"/.config/hoangducdt/*|"$state"/*|"$own"/*|"$ownst"/*) echo "template: $out is the shell's own file" >&2; exit 2 ;;
esac
work="$(mktemp -d)"; tmp=""
trap 'rm -rf "$work"; [ -z "$tmp" ] || rm -f -- "$tmp"' EXIT
cat > "$work/new"
lock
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
    shopt -s nullglob; olds=("$bdir/$base".[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]); shopt -u nullglob
    n=$(( ${#olds[@]} - 30 ))
    [ "$n" -le 0 ] || rm -f -- "${olds[@]:0:$n}"
  fi
fi
mkdir -p "$(dirname -- "$target")"
tmp="$(mktemp "$(dirname -- "$target")/.sell-template.XXXXXX")"
cat "$work/new" > "$tmp"
if [ -f "$target" ]; then chmod --reference="$target" "$tmp"; else chmod 0644 "$tmp"; fi
mv -f -- "$tmp" "$target"; tmp=""
new="$(md5sum < "$target" | cut -d' ' -f1)"
{ awk -F '\t' -v p="$target" '$2 != p' "$rec" 2>/dev/null || true; printf '%s\t%s\n' "$new" "$target"; } > "$state/.templates.md5.new"
mv -f -- "$state/.templates.md5.new" "$rec"
