#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
app="${1:-}"
[[ "$app" =~ ^[a-z]+$ ]] && [ -f "$repo/app-$app.qml" ] || { echo "app.sh: view|files|edit [FILE…]" >&2; exit 2; }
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
if [ "$app" = edit ]; then
    call() { timeout 5 qs ipc -p "$repo/app-edit.qml" call editor "$@" 2>/dev/null; }
    if [ "$(call raise)" = ok ]; then
        for ((i = 0; i < n; i++)); do v="SELL_APP_ARG$i"; [ "$(call openFile "${!v}")" = ok ] || break; done
        [ "$i" -lt "$n" ] || exit 0
    fi
fi
exec "$repo/scripts/run.sh" -p "$repo/app-$app.qml"
