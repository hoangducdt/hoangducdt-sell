#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# shellcheck source=scripts/go-build.sh
. "$here/go-build.sh"
out=${1:?usage: prebuild.sh <folder>   GOARCH=<arch> to build for another machine}
mkdir -p "$out"
out=$(cd "$out" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

for spec in "sell-files files files-build.sh ." "sell-clip clip clip-build.sh ." "sell-get get get-build.sh ." "sell-night night night-build.sh ." "sell-drive onedrive onedrive-build.sh ./cmd/sell-drive"; do
    read -r name src script pkg <<< "$spec"
    if ! go_build_safe "$here/../$src" "$tmp/cache" "$out/$name" "$pkg" "$tmp/err"; then
        printf 'prebuild: %s: %s\n' "$name" "$(tail -n 5 "$tmp/err" | tr '\n' ' ')" >&2
        exit 1
    fi
    env -u SELL_NESTED bash "$here/$script" --want > "$out/$name.version"
done
