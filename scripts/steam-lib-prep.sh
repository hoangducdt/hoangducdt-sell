#!/usr/bin/env bash
set -euo pipefail
dir=${1:-}
[[ "$dir" == /* && "$dir" != *$'\n'* && "$dir" != *'"'* && "$dir" != *\\* && "/$dir/" != */../* ]] || { echo "thư mục không hợp lệ: $dir" >&2; exit 2; }
if pgrep -x steam >/dev/null || pgrep -x steamwebhelper >/dev/null; then echo "Steam đang chạy" >&2; exit 75; fi
mkdir -p -- "$dir/steamapps"
m="$dir/libraryfolder.vdf"
cid=""
[ -s "$m" ] && cid=$(sed -n 's/^[[:space:]]*"contentid"[[:space:]]*"\([0-9]\{1,20\}\)".*/\1/p' -- "$m" | head -n1)
if [ -z "$cid" ]; then
    cid=$(( $(od -An -N8 -tu8 /dev/urandom | tr -d ' ') & 0x7fffffffffffffff ))
    [ ! -e "$m" ] || cp -p -- "$m" "$m.bad"
    printf '"libraryfolder"\n{\n\t"contentid"\t\t"%s"\n\t"label"\t\t""\n}\n' "$cid" > "$m"
fi
printf '%s\t%s\n' "$cid" "$(df -B1 --output=size -- "$dir" | tail -n1 | tr -d ' ')"
