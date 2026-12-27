#!/usr/bin/env bash
set -euo pipefail
usage() {
    cat <<'EOF'
Files of Sell's text editor (app-edit.qml, docs/6.174-text-editor.md).
  edit-io.sh open <file> [encoding]              first line "encoding TAB bom TAB stamp TAB writable", then the text as UTF-8
  edit-io.sh hex <file> <row> <rows>             that many rows of 16 bytes, after a line with the size
  edit-io.sh sums                                MD5 and SHA sums of stdin
  edit-io.sh stamp <file>                        the stamp alone ("none" when the file is gone)
  edit-io.sh save <file> <encoding> <0|1> <stamp|any>   text on stdin; prints the new stamp
  edit-io.sh keep <name> | drop <name>           a copy that is not saved yet, or session.json, in the state folder
  edit-io.sh kept <name>
  edit-io.sh start                               the names of the copies kept, then session.json
Exit: 3 changed outside · 4 not text · 5 too large · 6 may not write · 7 not a file · 8 letters the encoding lacks · 9 no such copy.
EOF
}
MAX=$((256 * 1024 * 1024))
state="${XDG_STATE_HOME:-$HOME/.local/state}/hoangducdt/edit"
stamp() { if [ -e "$1" ]; then stat -L -c '%i:%s:%.9Y' -- "$1"; else echo none; fi; }
target() { readlink -zm -- "$1" | tr -d '\0'; printf x; }
fail() { echo "edit-io: $2" >&2; exit "$1"; }
kept_file() { [[ "$1" =~ ^[a-z0-9]{1,32}(\.json)?$ ]] || fail 2 "bad name"; printf '%s/%s' "$state" "$1"; }
ENCODINGS=" UTF-8 UTF-16LE UTF-16BE WINDOWS-1258 TCVN VISCII WINDOWS-1250 WINDOWS-1251 WINDOWS-1252 WINDOWS-1254 ISO-8859-1 KOI8-R MACINTOSH GB18030 BIG5 SHIFT_JIS EUC-JP EUC-KR "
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
drop) rm -f -- "$(kept_file "$2")" ;;
*) usage; exit 2 ;;
esac
