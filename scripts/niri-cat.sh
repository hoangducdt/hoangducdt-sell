#!/usr/bin/env bash
# niri-cat.sh <niri config dir> — the user's niri config as niri reads it: config.kdl with every
# `include` expanded in place, in order (paths relative to the including file; each file once;
# commented-out, missing and sell-* fragments skipped). Settings reads the user's binds from it.
# niri-cat.sh --files <dir> — the same files, one path a line, in that order (6.53.1: which file
# holds which bind, to edit it there).
set -uo pipefail
files=0
[ "${1:-}" = --files ] && { files=1; shift; }
dir=${1:?dir}
declare -A seen
emit() {
    local f; f=$(readlink -m -- "$1")
    [ -f "$f" ] && [ -z "${seen[$f]:-}" ] || return 0
    seen[$f]=1
    [ "$files" = 1 ] && printf '%s\n' "$1"
    local base; base=$(dirname -- "$1")
    while IFS= read -r line || [ -n "$line" ]; do
        if [[ "$line" =~ ^[[:space:]]*include[[:space:]]+\"([^\"]+)\" ]]; then
            local inc=${BASH_REMATCH[1]}
            case "$(basename -- "$inc")" in sell-*) continue ;; esac
            [[ "$inc" = /* ]] || inc="$base/$inc"
            emit "$inc"
        elif [ "$files" = 0 ]; then
            printf '%s\n' "$line"
        fi
    done < "$f"
}
emit "$dir/config.kdl"
