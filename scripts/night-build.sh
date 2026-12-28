#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/go-build.sh
. "$here/go-build.sh"

go_tool sell-night "$here/../night" "${XDG_DATA_HOME:-$HOME/.local/share}/hoangducdt/night" "${SELL_NIGHT_BINDIR:-$HOME/.local/bin}" \
    "${SELL_NIGHT_LOCK_WAIT:-600}" "Sell's night light" "$here/night-build.sh" "$@"
