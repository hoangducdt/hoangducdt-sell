#!/usr/bin/env bash
set -euo pipefail
usage() {
    cat <<'EOF'
Files of Sell's text editor (app-edit.qml, docs/6.174-text-editor.md).
  edit-io.sh open <file> [encoding]              first line "encoding TAB bom TAB stamp TAB writable", then the text as UTF-8
  edit-io.sh hex <file> <row> <rows>             that many rows of 16 bytes, after a line with the size
  edit-io.sh sums                                MD5 and SHA sums of stdin
  edit-io.sh stamp <file>                        the stamp alone ("none" when the file is gone)
  edit-io.sh save <file> <encoding> <0|1> <stamp|any> [keep|must]   text on stdin; prints the new stamp
  edit-io.sh keep <name> | drop <name>           a copy that is not saved yet, or session.json, in the state folder
  edit-io.sh kept <name>
  edit-io.sh rename <file> <new path>            never over another file (10)
  edit-io.sh may <file> <0|1>                    whether the owner may write; prints 0 or 1
  edit-io.sh times <file>…                       the time each one was changed, a line each
  edit-io.sh names <folder>                      what is in it: "d" or "f", a tab, the name, NUL
  edit-io.sh backup <file>                       a copy in the state folder, the last 20 of each file
  edit-io.sh print <printer|""> <title>          text on stdin
  edit-io.sh printers
  edit-io.sh clip <type>                         the clipboard as text/html or text/rtf
  edit-io.sh start                               the names of the copies kept, then session.json
Exit: 3 changed outside · 4 not text · 5 too large · 6 may not write · 7 not a file · 8 letters the encoding lacks · 9 no such copy · 10 the name is taken.
EOF
}
MAX=$((256 * 1024 * 1024))
state="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/edit"
stamp() { if [ -e "$1" ]; then stat -L -c '%i:%s:%.9Y' -- "$1"; else echo none; fi; }
target() { readlink -zm -- "$1" | tr -d '\0'; printf x; }
fail() { echo "edit-io: $2" >&2; exit "$1"; }
kept_file() { [[ "$1" =~ ^[a-z0-9]{1,32}(\.json)?$ ]] || fail 2 "bad name"; printf '%s/%s' "$state" "$1"; }
ENCODINGS=" UTF-8 UTF-16LE UTF-16BE WINDOWS-1258 TCVN VISCII WINDOWS-1250 WINDOWS-1251 WINDOWS-1252 WINDOWS-1253 WINDOWS-1254 WINDOWS-1255 WINDOWS-1256 WINDOWS-1257 ISO-8859-1 ISO-8859-2 ISO-8859-3 ISO-8859-4 ISO-8859-5 ISO-8859-6 ISO-8859-7 ISO-8859-8 ISO-8859-9 ISO-8859-13 ISO-8859-14 ISO-8859-15 KOI8-R KOI8-U MACINTOSH MAC-CYRILLIC CP437 CP737 CP775 CP850 CP852 CP855 CP857 CP858 CP860 CP861 CP862 CP863 CP865 CP866 CP869 TIS-620 GB18030 BIG5 SHIFT_JIS EUC-JP EUC-KR UHC "
known() { [[ "$1" =~ ^[A-Z0-9_-]+$ && "$ENCODINGS" == *" $1 "* ]] || fail 2 "unknown encoding: $1"; }

case "${1:-}" in
open)
    file=$2 as=${3:-}
    [ -z "$as" ] || known "$as"
    [ -e "$file" ] || { printf 'UTF-8\t0\tnone\t1\n'; exit 0; }
    [ -f "$file" ] || fail 7 "not a file: $file"
    [ -r "$file" ] || fail 6 "may not read: $file"
    [ "$(stat -L -c %s -- "$file")" -le "$MAX" ] || fail 5 "too large"
    at=$(stamp "$file")
    head=$(head -c 3 -- "$file" | od -An -tx1 | tr -d ' \n')
    enc=UTF-8 bom=0
    case "$as:$head" in
    :efbbbf | UTF-8:efbbbf) bom=3 ;;
    :fffe* | UTF-16LE:fffe*) enc=UTF-16LE bom=2 ;;
    :feff* | UTF-16BE:feff*) enc=UTF-16BE bom=2 ;;
    [A-Z]*:*)
        enc=$as
        iconv -f "$enc" -t UTF-8 < "$file" > /dev/null 2>&1 || fail 8 "not $enc" ;;
    *)
        if LC_ALL=C grep -qaP '\x00' < "$file"; then fail 4 "not text"; fi
        if ! iconv -f UTF-8 -t UTF-8 < "$file" > /dev/null 2>&1; then
            for enc in WINDOWS-1258 ISO-8859-1; do iconv -f "$enc" -t UTF-8 < "$file" > /dev/null 2>&1 && break; done
        fi ;;
    esac
    may=1; [ -w "$file" ] || may=0
    printf '%s\t%s\t%s\t%s\n' "$enc" "$((bom > 0))" "$at" "$may"
    tail -c "+$((bom + 1))" -- "$file" | iconv -f "$enc" -t UTF-8
    ;;
hex)
    [ -f "$2" ] || fail 7 "not a file: $2"
    [ -r "$2" ] || fail 6 "may not read: $2"
    [[ "$3$4" =~ ^[0-9]+$ ]] || fail 2 "bad row"
    stat -L -c %s -- "$2"
    od -A n -v -w16 -t x1z -j "$(($3 * 16))" -N "$(($4 * 16))" -- "$2"
    ;;
sums)
    tmp=$(mktemp)
    trap 'rm -f -- "$tmp"' EXIT
    cat > "$tmp"
    for s in md5 sha1 sha256 sha512; do printf '%s ' "$s"; "${s}sum" < "$tmp" | cut -d' ' -f1; done
    ;;
stamp) stamp "$2" ;;
save)
    file=$(target "$2") enc=$3 bom=$4 want=$5
    file=${file%x}
    known "$enc"
    dir=${file%/*}
    dir=${dir:-/}
    [ ! -e "$file" ] || [ -f "$file" ] || fail 7 "not a file: $file"
    [ "$want" = any ] || [ "$(stamp "$file")" = "$want" ] || fail 3 "changed outside"
    [ ! -e "$file" ] || [ -w "$file" ] || fail 6 "may not write: $file"
    [ -d "$dir" ] && [ -w "$dir" ] || fail 6 "may not write in: $dir"
    case "${6:-}" in keep) "$0" backup "$file" || : ;; must) "$0" backup "$file" || fail 1 "no backup: $file" ;; esac
    tmp=$(mktemp -- "$dir/.sell-edit-XXXXXX") || fail 6 "may not write in: $dir"
    trap 'rm -f -- "$tmp"' EXIT
    if [ -e "$file" ]; then cp --attributes-only --preserve=all -- "$file" "$tmp" 2>/dev/null || chmod --reference="$file" -- "$tmp"
    else chmod "$(printf '%o' $((0666 & ~$(umask))))" -- "$tmp"; fi
    {
        case "$bom:$enc" in 1:UTF-8) printf '\xef\xbb\xbf' ;; 1:UTF-16LE) printf '\xff\xfe' ;; 1:UTF-16BE) printf '\xfe\xff' ;; esac
        if [ "$enc" = UTF-8 ]; then cat; else iconv -f UTF-8 -t "$enc" 2>/dev/null || fail 8 "$enc lacks some letters"; fi
    } > "$tmp" || exit $?
    sync -- "$tmp"
    [ "$(target "$2")" = "${file}x" ] || fail 3 "the link points elsewhere now"
    [ "$want" = any ] || [ "$(stamp "$file")" = "$want" ] || fail 3 "changed outside"
    if [ -e "$file" ] && { [ "$(stat -c %h -- "$file")" != 1 ] || [ "$(stat -c %u:%g -- "$file")" != "$(stat -c %u:%g -- "$tmp")" ]; }; then
        old=$(mktemp -- "$dir/.sell-edit-XXXXXX") || fail 6 "may not write in: $dir"
        cp -- "$file" "$old" || { rm -f -- "$old"; exit 1; }
        sync -- "$old"
        trap '' HUP INT TERM
        if ! { cat -- "$tmp" > "$file" && sync -- "$file"; }; then
            cat -- "$old" > "$file" && sync -- "$file" && rm -f -- "$old"
            fail 1 "could not write: $file"
        fi
        rm -f -- "$old"
    else
        mv -fT -- "$tmp" "$file"
        trap - EXIT
    fi
    stamp "$file"
    ;;
keep)
    out=$(kept_file "$2")
    umask 077
    mkdir -p -- "$state"
    chmod 700 -- "$state"
    cat > "$out.new"
    sync -- "$out.new"
    mv -fT -- "$out.new" "$out"
    ;;
kept)
    from=$(kept_file "$2")
    cat -- "$from" 2>/dev/null || exit 9
    ;;
start)
    find "$state" -maxdepth 1 -type f -regextype posix-extended -regex '.*/t[a-z0-9]{1,31}' -printf '%f ' 2>/dev/null || true
    echo
    cat -- "$state/session.json" 2>/dev/null || true
    ;;
rename)
    [ -f "$2" ] || fail 7 "not a file: $2"
    [ ! -e "$3" ] && [ ! -L "$3" ] || fail 10 "taken: $3"
    [ -w "$(dirname -- "$2")" ] && [ -w "$(dirname -- "$3")" ] || fail 6 "may not rename: $2"
    mv -nT -- "$2" "$3"
    [ ! -e "$2" ] && [ ! -L "$2" ] || fail 10 "taken: $3"
    ;;
may)
    [ -f "$2" ] || fail 7 "not a file: $2"
    if [ "$3" = 1 ]; then chmod u+w -- "$2"; else chmod a-w -- "$2"; fi || fail 6 "may not change: $2"
    if [ -w "$2" ]; then echo 1; else echo 0; fi
    ;;
times) shift; for f; do stat -L -c %Y -- "$f" 2>/dev/null || echo 0; done ;;
names)
    [ -d "$2" ] && [ -r "$2" ] || fail 6 "may not read: $2"
    find "$2/" -mindepth 1 -maxdepth 1 \( -xtype d -printf 'd\t%f\0' -o -printf 'f\t%f\0' \) | head -z -n 5000
    ;;
backup)
    file=$(target "$2")
    file=${file%x}
    [ -f "$file" ] || exit 0
    umask 077
    to="${state%/*}/edit-backups$file"
    mkdir -p -- "$to" || exit 1
    cp -- "$file" "$to/$(date +%Y%m%d-%H%M%S-%N)" || exit 1
    find "$to" -maxdepth 1 -type f -printf '%f\0' | sort -zr | tail -z -n +21 | while IFS= read -r -d '' old; do rm -f -- "${to:?}/${old:?}"; done
    ;;
printers) command -v lpstat > /dev/null || fail 1 "no lpstat"; LC_ALL=C lpstat -e 2>/dev/null || true ;;
print)
    command -v lp > /dev/null || fail 1 "no lp"
    if [ -n "$2" ]; then lp -d "$2" -t "$3" -; else lp -t "$3" -; fi
    ;;
clip) [[ "$2" =~ ^text/(html|rtf)$ ]] || fail 2 "bad type"; wl-paste --no-newline --type "$2" ;;
drop) rm -f -- "$(kept_file "$2")" ;;
*) usage; exit 2 ;;
esac
