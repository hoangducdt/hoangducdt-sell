#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/go-build.sh
. "$here/go-build.sh"

go_tool sell-files "$here/../files" "${XDG_DATA_HOME:-$HOME/.local/share}/hoangducdt/files" "${SELL_FILES_BINDIR:-$HOME/.local/bin}" \
    "${SELL_FILES_LOCK_WAIT:-600}" "Sell's file manager" "$here/files-build.sh" "$@"
