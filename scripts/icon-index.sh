#!/usr/bin/env bash
set -uo pipefail
IFS=: read -ra data <<< "${XDG_DATA_HOME:-$HOME/.local/share}:${XDG_DATA_DIRS:-/usr/local/share:/usr/share}"
bases=("$HOME/.icons"); for d in "${data[@]}"; do [ -n "$d" ] && bases+=("${d%/}/icons"); done
order=(); declare -A seen=([hicolor]=1)
add() { case "$1" in ""|.*|*/*) return ;; esac; [ -n "${seen[$1]:-}" ] || { seen[$1]=1; order+=("$1"); }; }
for t in "$@"; do add "$t"; done
for ((i = 0; i < ${#order[@]}; i++)); do
    for b in "${bases[@]}"; do
        [ -f "$b/${order[i]}/index.theme" ] || continue
        IFS=, read -ra up <<< "$(sed -n 's/^Inherits *= *//p' "$b/${order[i]}/index.theme" | head -n 1 | tr -d ' \r')"
        for t in "${up[@]}"; do add "$t"; done
        break
    done
done
n=0
for t in "${order[@]}" hicolor; do
    n=$((n + 1))
    for b in "${bases[@]}"; do
        [ -d "$b/$t" ] && find -L "$b/$t" -type f \( -name '*.svg' -o -name '*.png' \) -printf "$n\t%P\t%p\n" 2>/dev/null
    done
done | awk -F '\t' '
    NF == 3 && $2 ~ /(^|\/)(apps|places|devices|mimetypes|mimes|categories|preferences|legacy)\// && $2 !~ /(^|\/)(symbolic|[^\/]*@[0-9]x?)\// {
        b = $2; sub(/.*\//, "", b); svg = (b ~ /\.svg$/); sub(/\.[^.]*$/, "", b)
        if ((b in at) && at[b] < $1) next
        s = svg ? 10000 : 0
        if (match($2, /(^|\/)[0-9]+(x[0-9]+)?\//)) { z = substr($2, RSTART, RLENGTH); gsub(/^\//, "", z); s += z + 0 }
        else if ($2 ~ /(^|\/)scalable\//) s += 5000
        if (!(b in at) || s > score[b]) { at[b] = $1; score[b] = s; file[b] = $3 }
    }
    END { for (b in file) printf "%s\t%s\n", b, file[b] }'
exit 0
