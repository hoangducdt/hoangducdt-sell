#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
mode=""
out=""
args=()
while [ "$#" -gt 0 ]; do
    case "$1" in
        --diff) mode="diff"; shift ;;
        --diff3) mode="diff3"; shift ;;
        --dirdiff) mode="dirdiff"; shift ;;
        --merge) mode="merge"; shift ;;
        -o|--output)
            [ "$#" -ge 2 ] || { echo "diff.sh: missing value for $1" >&2; exit 2; }
            out="$2"; shift 2 ;;
        -h|--help)
            echo "diff.sh [--diff|--diff3|--dirdiff|--merge] [-o OUT] PATH1 PATH2 [PATH3 [OUT]]"
            echo "Git difftool:  git config --global diff.tool sell && git config --global difftool.sell.cmd '\"$repo/scripts/diff.sh\" --diff \"\$LOCAL\" \"\$REMOTE\"'"
            echo "Git mergetool: git config --global merge.tool sell && git config --global mergetool.sell.cmd '\"$repo/scripts/diff.sh\" --merge \"\$BASE\" \"\$LOCAL\" \"\$REMOTE\" -o \"\$MERGED\"'"
            exit 0 ;;
        --) shift; while [ "$#" -gt 0 ]; do args+=("$1"); shift; done ;;
        *) args+=("$1"); shift ;;
    esac
done
[ "${#args[@]}" -ge 2 ] || { echo "diff.sh: need at least 2 paths" >&2; exit 2; }
abs_path() {
    local p="$1"
    case "$p" in
        /*) printf '%s' "$p" ;;
        *) printf '%s' "$PWD/$p" ;;
    esac
}
if [ -z "$mode" ]; then
    if [ -d "${args[0]}" ] && [ -d "${args[1]}" ]; then
        mode="dirdiff"
    elif [ "${#args[@]}" -ge 3 ]; then
        mode="diff3"
    else
        mode="diff"
    fi
fi
if [ "$mode" = merge ] && [ -z "$out" ] && [ "${#args[@]}" -ge 4 ]; then
    out="${args[3]}"
    args=("${args[0]}" "${args[1]}" "${args[2]}")
fi
n=0
for a in "${args[@]}"; do
    export "SELL_APP_ARG$n=$(abs_path "$a")"
    n=$((n + 1))
done
export SELL_APP_ARGC="$n"
export SELL_DIFF_MODE="$mode"
if [ -n "$out" ]; then
    SELL_DIFF_OUT="$(abs_path "$out")"
    export SELL_DIFF_OUT
fi
exec "$repo/scripts/run.sh" -p "$repo/app-edit.qml"
