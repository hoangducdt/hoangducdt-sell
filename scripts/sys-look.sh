#!/usr/bin/env bash
# List installed GTK themes, icon themes and cursor themes as "<kind>\t<name>" lines.
set -uo pipefail
dirs_t=("$HOME/.themes" "$HOME/.local/share/themes" /usr/share/themes)
dirs_i=("$HOME/.icons" "$HOME/.local/share/icons" /usr/share/icons)
printf 'gtk\tAdwaita\n'   # built into GTK (it has no theme folder)
for d in "${dirs_t[@]}"; do
  # a look has gtk.css (Emacs / Default only carry gtk-keys.css: key bindings)
  for t in "$d"/*/; do [ -f "$t/gtk-3.0/gtk.css" ] && printf 'gtk\t%s\n' "$(basename "$t")"; done
done 2>/dev/null
for d in "${dirs_i[@]}"; do
  for t in "$d"/*/; do
    n=$(basename "$t")
    [ -d "$t/cursors" ] && printf 'cursor\t%s\n' "$n"
    [ -f "$t/index.theme" ] && grep -q '^Directories=' "$t/index.theme" 2>/dev/null && printf 'icon\t%s\n' "$n"
  done
done 2>/dev/null
exit 0
