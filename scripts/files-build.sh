#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
self=$here/$(basename "${BASH_SOURCE[0]}")
src=$here/../files
data=${XDG_DATA_HOME:-$HOME/.local/share}
bindir=${SELL_FILES_BINDIR:-$HOME/.local/bin}
bin=$bindir/sell-files
state=$data/hoangducdt/files
version=$state/VERSION
builderr=$state/build-error
gocache=${XDG_CACHE_HOME:-$HOME/.cache}/hoangducdt/go
go=${GO:-go}

# shellcheck source=scripts/go-build.sh
. "$here/go-build.sh"

mode=build
case ${1:-} in
    "") ;;
    --check) mode=check ;;
    --uninstall) mode=uninstall ;;
    *) echo "unknown argument: $1" >&2; exit 64 ;;
esac

want() {
    (cd "$src" && find . -type f \( -name '*.go' -o -name go.mod -o -name go.sum \) -print0 \
        | LC_ALL=C sort -z | xargs -0 sha256sum; sha256sum < "$self"; sha256sum < "$here/go-build.sh") | sha256sum | cut -d' ' -f1
}

if [ "$mode" = check ]; then
    [ -x "$bin" ] || { echo missing; exit 2; }
    [ "$(cat "$version" 2>/dev/null)" = "$(want)" ] || { echo stale; exit 1; }
    echo ok; exit 0
fi

if [ "$mode" = uninstall ]; then
    rm -f "$bin" "$version" "$builderr"
    exit 0
fi

failed() { mkdir -p "$state" && printf '%s\n' "$1" > "$builderr"; echo "$1"; exit "$2"; }
case $bin in *[[:space:]\"\\%]*) echo "unsupported path: $bin"; exit 65 ;; esac
mkdir -p "$state"
exec 9> "$state/.build.lock"
flock -w "${SELL_FILES_LOCK_WAIT:-600}" 9 || failed "another build of Sell's file manager is running" 6
if [ -x "$bin" ] && [ "$(cat "$version" 2>/dev/null)" = "$(want)" ]; then echo ok; exit 0; fi
command -v "$go" >/dev/null 2>&1 || failed "missing go" 4
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if ! go_build_safe "$src" "$gocache" "$tmp/sell-files" . "$tmp/err"; then
    failed "build failed: $(tail -n 5 "$tmp/err" | tr '\n' ' ')" 5
fi
mkdir -p "$bindir"
install -m 0755 "$tmp/sell-files" "$bindir/.sell-files.new"
mv -f "$bindir/.sell-files.new" "$bin"
rm -f "$builderr"
want > "$version"
echo ok
