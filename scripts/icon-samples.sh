#!/usr/bin/env bash
# Sample icons of each installed icon theme, for the Settings preview:
# "<theme>\t<icon>\t<path>" (scalable or the largest bitmap the theme itself ships).
set -uo pipefail
icons=(folder user-home utilities-terminal internet-web-browser text-x-generic preferences-system multimedia-audio-player image-x-generic)
for d in "$HOME/.icons" "$HOME/.local/share/icons" /usr/share/icons; do
  for t in "$d"/*/; do
    [ -f "$t/index.theme" ] && grep -q '^Directories=' "$t/index.theme" 2>/dev/null || continue
    n=$(basename "$t")
    # one find per theme; pick per icon: svg first, then the biggest png (by path size number)
    find -L "$t" -type f \( -name '*.svg' -o -name '*.png' \) 2>/dev/null \
      | awk -v theme="$n" -v list="${icons[*]}" '
        BEGIN { split(list, a, " "); for (i in a) want[a[i]] = 1 }
        {
          f = $0; b = f; sub(/.*\//, "", b); ext = b; sub(/.*\./, "", ext); sub(/\.[^.]*$/, "", b)
          if (!(b in want)) next
          s = (ext == "svg") ? 10000 : 0
          if (match(f, /\/[0-9]+(x[0-9]+)?(@[0-9]x)?\//)) s += substr(f, RSTART + 1, RLENGTH - 2) + 0
          if (!(b in best) || s > score[b]) { best[b] = f; score[b] = s }
        }
        END { for (b in best) printf "%s\t%s\t%s\n", theme, b, best[b] }'
  done
done
exit 0
