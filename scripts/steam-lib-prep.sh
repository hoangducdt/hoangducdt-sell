#!/usr/bin/env bash
# A folder made ready to be a Steam library (6.157.10, Settings → Gaming → Thư viện Steam; lib/steamlibs.js), as
# the user:
#   steam-lib-prep.sh <folder>   makes <folder>/steamapps and, when missing, the library's marker
#       <folder>/libraryfolder.vdf (a new contentid); an old library's marker is kept (Steam finds its games again).
#       Prints "contentid<TAB>bytes of the drive". Exit 75: Steam is running (it writes its files over on exit).
set -euo pipefail
dir=${1:-}
[[ "$dir" == /* && "$dir" != *$'\n'* && "$dir" != *'"'* && "$dir" != *\\* && "/$dir/" != */../* ]] || { echo "thư mục không hợp lệ: $dir" >&2; exit 2; }
if pgrep -x steam >/dev/null || pgrep -x steamwebhelper >/dev/null; then echo "Steam đang chạy" >&2; exit 75; fi
mkdir -p -- "$dir/steamapps"
m="$dir/libraryfolder.vdf"
cid=""
[ -s "$m" ] && cid=$(sed -n 's/^[[:space:]]*"contentid"[[:space:]]*"\([0-9]\{1,20\}\)".*/\1/p' -- "$m" | head -n1)
if [ -z "$cid" ]; then
    # a random 63-bit number, as the installer makes (python random.getrandbits(63))
    cid=$(( $(od -An -N8 -tu8 /dev/urandom | tr -d ' ') & 0x7fffffffffffffff ))
    [ ! -e "$m" ] || cp -p -- "$m" "$m.bad"
    printf '"libraryfolder"\n{\n\t"contentid"\t\t"%s"\n\t"label"\t\t""\n}\n' "$cid" > "$m"
fi
printf '%s\t%s\n' "$cid" "$(df -B1 --output=size -- "$dir" | tail -n1 | tr -d ' ')"
