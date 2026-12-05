#!/usr/bin/env bash
# niri-cat.sh <niri config dir> — the user's niri config as niri reads it: config.kdl with every
# `include` expanded in place, in order (paths relative to the including file; each file once;
# commented-out, missing and sell-* fragments skipped). Settings reads the user's binds from it.
set -uo pipefail
dir=${1:?dir}
declare -A seen
emit() {
    local f; f=$(readlink -m -- "$1")
    [ -f "$f" ] && [ -z "${seen[$f]:-}" ] || return 0
    seen[$f]=1
    local base; base=$(dirname -- "$1")
    while IFS= read -r line || [ -n "$line" ]; do
        if [[ "$line" =~ ^[[:space:]]*include[[:space:]]+\"([^\"]+)\" ]]; then
            local inc=${BASH_REMATCH[1]}
            case "$(basename -- "$inc")" in sell-*) continue ;; esac
            [[ "$inc" = /* ]] || inc="$base/$inc"
            emit "$inc"
        else
            printf '%s\n' "$line"
        fi
    done < "$f"
}
emit "$dir/config.kdl"
