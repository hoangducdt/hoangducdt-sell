#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/go-build.sh
. "$here/go-build.sh"

go_tool sell-clip "$here/../clip" "${XDG_DATA_HOME:-$HOME/.local/share}/hoangducdt/clip" "${SELL_CLIP_BINDIR:-$HOME/.local/bin}" \
    "${SELL_CLIP_LOCK_WAIT:-600}" "Sell's clipboard store" "$here/clip-build.sh" "$@"
