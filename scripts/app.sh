#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
app="${1:-}"
[[ "$app" =~ ^[a-z]+$ ]] && [ -f "$repo/app-$app.qml" ] || { echo "app.sh: view|files [FILE…]" >&2; exit 2; }
shift
n=0
for a in "$@"; do
    case "$a" in
        file://*) a="${a#file://}"; a="/${a#*/}"; a="${a//\\/\\\\}"; printf -v a '%b' "${a//%/\\x}" ;;
        /*) ;;
        *) a="$PWD/$a" ;;
    esac
    export "SELL_APP_ARG$n=$a"
    n=$((n + 1))
done
export SELL_APP_ARGC="$n"
exec "$repo/scripts/run.sh" -p "$repo/app-$app.qml"
