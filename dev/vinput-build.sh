#!/usr/bin/env bash
# Build vinput (virtual pointer + keyboard for Wayland, usage at the top of vinput.c).
#   dev/vinput-build.sh [out dir]      → <out dir>/vinput   (default: ${XDG_CACHE_HOME:-~/.cache}/vinput)
# Rebuilds only when vinput.c or a protocol file is newer than the binary. Prints the binary's path.
# Needs: gcc, wayland-scanner, libwayland-client, libxkbcommon (Arch: wayland, libxkbcommon).
set -euo pipefail
src="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="${1:-${XDG_CACHE_HOME:-$HOME/.cache}/vinput}"
mkdir -p "$out"
bin="$out/vinput"
if [ -x "$bin" ] && [ "$bin" -nt "$src/vinput.c" ] \
   && [ "$bin" -nt "$src/wlr-virtual-pointer-unstable-v1.xml" ] && [ "$bin" -nt "$src/virtual-keyboard-unstable-v1.xml" ]; then
    echo "$bin"; exit 0
fi
for t in gcc wayland-scanner; do command -v "$t" >/dev/null || { echo "thiếu $t" >&2; exit 1; }; done
for p in wlr-virtual-pointer-unstable-v1 virtual-keyboard-unstable-v1; do
    wayland-scanner client-header "$src/$p.xml" "$out/$p.h"
    wayland-scanner private-code "$src/$p.xml" "$out/$p.c"
done
gcc -O1 -Wall -I"$out" -o "$bin" "$src/vinput.c" "$out/wlr-virtual-pointer-unstable-v1.c" \
    "$out/virtual-keyboard-unstable-v1.c" -lwayland-client -lxkbcommon
echo "$bin"
