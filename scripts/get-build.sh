#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/go-build.sh
. "$here/go-build.sh"

go_tool sell-get "$here/../get" "${XDG_DATA_HOME:-$HOME/.local/share}/hoangducdt/get" "${SELL_GET_BINDIR:-$HOME/.local/bin}" \
    "${SELL_GET_LOCK_WAIT:-600}" "Sell's download manager" "$here/get-build.sh" "$@"
