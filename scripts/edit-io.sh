#!/usr/bin/env bash
set -euo pipefail
usage() {
    cat <<'EOF'
Files of Sell's text editor (app-edit.qml, docs/6.174-text-editor.md).
  edit-io.sh open <file>                         first line "encoding TAB bom TAB stamp TAB writable", then the text as UTF-8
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
fail() { echo "edit-io: $2" >&2; exit "$1"; }
kept_file() { [[ "$1" =~ ^[a-z0-9]{1,32}(\.json)?$ ]] || fail 2 "bad name"; printf '%s/%s' "$state" "$1"; }
known() { case "$1" in UTF-8 | UTF-16LE | UTF-16BE | WINDOWS-1258 | WINDOWS-1252 | ISO-8859-1) ;; *) fail 2 "unknown encoding: $1" ;; esac; }

case "${1:-}" in
open)
    file=$2
    [ -e "$file" ] || { printf 'UTF-8\t0\tnone\t1\n'; exit 0; }
    [ -f "$file" ] || fail 7 "not a file: $file"
    [ -r "$file" ] || fail 6 "may not read: $file"
    [ "$(stat -L -c %s -- "$file")" -le "$MAX" ] || fail 5 "too large"
    at=$(stamp "$file")
    head=$(head -c 3 -- "$file" | od -An -tx1 | tr -d ' \n')
    enc=UTF-8 bom=0
    case "$head" in
    efbbbf) bom=3 ;;
    fffe*) enc=UTF-16LE bom=2 ;;
    feff*) enc=UTF-16BE bom=2 ;;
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
stamp) stamp "$2" ;;
save)
    file=$(readlink -m -- "$2") enc=$3 bom=$4 want=$5
    known "$enc"
    dir=$(dirname -- "$file")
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
    [ "$want" = any ] || [ "$(stamp "$file")" = "$want" ] || fail 3 "changed outside"
    if [ -e "$file" ] && { [ "$(stat -c %h -- "$file")" != 1 ] || [ "$(stat -c %u:%g -- "$file")" != "$(stat -c %u:%g -- "$tmp")" ]; }; then
        cat -- "$tmp" > "$file"
        sync -- "$file"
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
kept) cat -- "$(kept_file "$2")" 2>/dev/null || exit 9 ;;
start)
    find "$state" -maxdepth 1 -type f -regextype posix-extended -regex '.*/t[a-z0-9]{1,31}' -printf '%f ' 2>/dev/null || true
    echo
    cat -- "$state/session.json" 2>/dev/null || true
    ;;
drop) rm -f -- "$(kept_file "$2")" ;;
*) usage; exit 2 ;;
esac
