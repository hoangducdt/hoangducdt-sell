#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
out=${1:?usage: prebuild.sh <folder>}
mkdir -p "$out"
out=$(cd "$out" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

for t in files clip; do
    upper=${t^^}
    if ! log=$(env "SELL_${upper}_BINDIR=$out" HOME="$tmp/home" XDG_DATA_HOME="$tmp/data" XDG_CACHE_HOME="$tmp/cache" \
        bash "$here/$t-build.sh" </dev/null 2>&1); then
        printf 'prebuild: sell-%s: %s\n' "$t" "$log" >&2
        exit 1
    fi
    cp "$tmp/data/hoangducdt/$t/VERSION" "$out/sell-$t.version"
done
