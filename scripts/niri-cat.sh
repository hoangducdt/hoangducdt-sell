#!/usr/bin/env bash
set -uo pipefail
nodes="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/niri-nodes.awk"
mode=text
case "${1:-}" in --files) mode=files; shift ;; --sell) mode=sell; shift ;; esac
dir=${1:?dir}
declare -A seen
emit() {
    local f; f=$(readlink -m -- "$1")
    [ -f "$f" ] && [ -z "${seen[$f]:-}" ] || return 0
    seen[$f]=1
    [ "$mode" = files ] && printf '%s\n' "$1"
    local base name first last arg i=0 line
    base=$(dirname -- "$1")
    local -A inc=() other=()
    while IFS=$'\t' read -r name first last arg; do
        if [ "$name" = include ] && [ -n "$arg" ]; then inc[$first]+="$arg"$'\n'
        else other[$first]=1; other[$last]=1; fi
    done < <(LC_ALL=C awk -f "$nodes" -- "$f")
    while IFS= read -r line || [ -n "$line" ]; do
        i=$((i + 1))
        if [ "$mode" = text ] && { [ -z "${inc[$i]:-}" ] || [ -n "${other[$i]:-}" ]; }; then printf '%s\n' "$line"; fi
        [ -n "${inc[$i]:-}" ] || continue
        while IFS= read -r arg; do
            [ -n "$arg" ] || continue
            case "$(basename -- "$arg")" in sell-*) [ "$mode" = sell ] && basename -- "$arg"; continue ;; esac
            [[ "$arg" = /* ]] || arg="$base/$arg"
            emit "$arg"
        done <<< "${inc[$i]}"
    done < "$f"
}
emit "$dir/config.kdl"
exit 0
