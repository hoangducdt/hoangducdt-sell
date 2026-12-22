#!/usr/bin/env bash
set -uo pipefail
files=0
[ "${1:-}" = --files ] && { files=1; shift; }
dir=${1:?dir}
include_re='^[[:space:]]*include([[:space:]]+[[:alnum:]_-]+=[^[:space:]"]+)*[[:space:]]+"([^"]+)"'
declare -A seen
emit() {
    local f; f=$(readlink -m -- "$1")
    [ -f "$f" ] && [ -z "${seen[$f]:-}" ] || return 0
    seen[$f]=1
    [ "$files" = 1 ] && printf '%s\n' "$1"
    local base; base=$(dirname -- "$1")
    while IFS= read -r line || [ -n "$line" ]; do
        if [[ "$line" =~ $include_re ]]; then
            local inc=${BASH_REMATCH[2]}
            case "$(basename -- "$inc")" in sell-*) continue ;; esac
            [[ "$inc" = /* ]] || inc="$base/$inc"
            emit "$inc"
        elif [ "$files" = 0 ]; then
            printf '%s\n' "$line"
        fi
    done < "$f"
}
emit "$dir/config.kdl"
