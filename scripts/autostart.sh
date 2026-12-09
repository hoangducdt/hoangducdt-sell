#!/usr/bin/env bash
# XDG autostart management (user overrides only; system files are never modified).
#   autostart.sh list                 → "<id>\t<name>\t<enabled 1|0>\t<user|system>\t<exec>"
#   autostart.sh set <id> <1|0>       → enable/disable (writes ~/.config/autostart/<id>)
#   autostart.sh add <app-id>         → copy that application's .desktop into autostart
#   autostart.sh remove <id>          → delete the user entry
set -uo pipefail
ud="${XDG_CONFIG_HOME:-$HOME/.config}/autostart"
sd=/etc/xdg/autostart
key() { grep -m1 "^$2=" "$1" 2>/dev/null | cut -d= -f2-; }
case "${1:-}" in
  list)
    declare -A seen
    for f in "$ud"/*.desktop "$sd"/*.desktop; do
      [ -f "$f" ] || continue
      id=$(basename "$f"); [ -n "${seen[$id]:-}" ] && continue; seen[$id]=1
      src=system; [ "${f#"$ud"}" != "$f" ] && src=user
      en=1; [ "$(key "$f" Hidden)" = "true" ] && en=0
      [ "$(key "$f" X-GNOME-Autostart-enabled)" = "false" ] && en=0
      oshow=$(key "$f" OnlyShowIn); case "$oshow" in ""|*niri*|*sell*) ;; *) continue ;; esac
      nshow=$(key "$f" NotShowIn); case "$nshow" in *niri*) continue ;; esac
      name=$(key "$f" Name); [ -n "$name" ] || name="$id"
      printf '%s\t%s\t%s\t%s\t%s\n' "$id" "$name" "$en" "$src" "$(key "$f" Exec)"
    done ;;
  set)
    id="${2:?}"; on="${3:?}"; case "$id" in */*|.*) exit 2 ;; esac
    mkdir -p "$ud"; f="$ud/$id"
    [ -f "$f" ] || { [ -f "$sd/$id" ] && cp -- "$sd/$id" "$f" || exit 1; }
    # Only touch keys of the [Desktop Entry] group (files often end with [Desktop Action …]).
    # (a temp file of its own: two toggles at once never share one — 5.66)
    t="$f.tmp.$$"
    if ! awk -v on="$on" '
      /^\[/ { ingrp = ($0 == "[Desktop Entry]"); print; if (ingrp && on != 1) print "Hidden=true"; next }
      ingrp && (/^Hidden=/ || /^X-GNOME-Autostart-enabled=/) { next }
      { print }' "$f" > "$t" || ! mv -- "$t" "$f"; then rm -f -- "$t"; exit 1; fi ;;
  add)
    id="${2:?}"; case "$id" in */*|.*) exit 2 ;; esac
    for d in "${XDG_DATA_HOME:-$HOME/.local/share}/applications" /usr/local/share/applications /usr/share/applications \
             "$HOME/.local/share/flatpak/exports/share/applications" /var/lib/flatpak/exports/share/applications; do
      if [ -f "$d/$id.desktop" ]; then mkdir -p "$ud"; cp -- "$d/$id.desktop" "$ud/$id.desktop"; exit 0; fi
    done
    exit 1 ;;
  remove)
    id="${2:?}"; case "$id" in */*|.*) exit 2 ;; esac; rm -f -- "$ud/$id" ;;
  *) exit 2 ;;
esac
