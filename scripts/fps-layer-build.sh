#!/usr/bin/env bash
# Build and install the Game HUD's Vulkan FPS layer (native/fps-layer, docs/5.72-game-hud.md) for
# this user — no root: the .so under ~/.local/share/hoangducdt/fps-layer/<arch>/, its manifest in
# ~/.local/share/vulkan/implicit_layer.d/ (the loader reads that folder; Steam's runtime imports it).
# 64-bit always; 32-bit too when `cc -m32` works (32-bit games through DXVK).
#   fps-layer-build.sh [--prefix DIR] [--manifests DIR] [--check]
#   --check: print ok | stale | missing (exit 0 | 1 | 2), build nothing
# Exit 3 + "missing vulkan-headers" when the compiler cannot find <vulkan/vk_layer.h>, 4 + "missing
# compiler" without one, 5 + "build failed: <the compiler's last lines>" (Settings shows the words).
# -Werror only with SELL_FPS_WERROR=1 (CI): on a user's machine a newer compiler's warning must not
# cost the FPS.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
src=${SELL_FPS_SRC:-$here/../native/fps-layer/sell_fps.c}
data=${XDG_DATA_HOME:-$HOME/.local/share}
prefix=$data/hoangducdt/fps-layer
manifests=$data/vulkan/implicit_layer.d
check=0
while [ $# -gt 0 ]; do
    case $1 in
        --prefix) prefix=$2; shift 2 ;;
        --manifests) manifests=$2; shift 2 ;;
        --check) check=1; shift ;;
        *) echo "unknown argument: $1" >&2; exit 64 ;;
    esac
done
case $prefix in /*) ;; *) prefix=$PWD/$prefix ;; esac
case $manifests in /*) ;; *) manifests=$PWD/$manifests ;; esac
cc=${CC:-cc}
# the source and this script (it writes the manifests): either newer than what is installed = stale
want=$(cat "$src" "${BASH_SOURCE[0]}" | sha256sum | cut -d' ' -f1)

if [ "$check" = 1 ]; then
    if [ ! -f "$prefix/x86_64/libsell_fps.so" ] || [ ! -f "$manifests/sell_fps.x86_64.json" ]; then echo missing; exit 2; fi
    if [ "$(cat "$prefix/VERSION" 2>/dev/null)" != "$want" ]; then echo stale; exit 1; fi
    # every arch with a manifest needs its library (a 32-bit one left without: audit 6 R1#L5)
    for m in "$manifests"/sell_fps.*.json; do
        [ -e "$m" ] || continue
        a=${m##*/sell_fps.}; a=${a%.json}
        [ -f "$prefix/$a/libsell_fps.so" ] || { echo stale; exit 1; }
    done
    echo ok; exit 0
fi

if ! command -v "$cc" >/dev/null 2>&1; then echo "missing compiler"; exit 4; fi
# (a here-string, not printf | cc: under pipefail a compiler done before reading killed printf with
# SIGPIPE — a false "missing vulkan-headers": 6.140)
if ! "$cc" -E -x c - <<< '#include <vulkan/vk_layer.h>' >/dev/null 2>&1; then
    echo "missing vulkan-headers"; exit 3
fi

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# shellcheck disable=SC2054  # the commas are the linker options themselves (-Wl,a,b), not separators
flags=(-std=gnu11 -O2 -fPIC -shared -fvisibility=hidden -Wall -Wextra -pthread -Wl,--no-undefined -Wl,-z,defs)
[ "${SELL_FPS_WERROR:-0}" = 1 ] && flags+=(-Werror)
if ! "$cc" "${flags[@]}" -o "$tmp/x86_64.so" "$src" 2>"$tmp/err"; then
    echo "build failed: $(tail -n 5 "$tmp/err" | tr '\n' ' ')"; exit 5
fi
archs=(x86_64)
if "$cc" -m32 "${flags[@]}" -o "$tmp/x86.so" "$src" 2>/dev/null; then archs+=(x86); fi

mkdir -p "$manifests"
for a in "${archs[@]}"; do
    mkdir -p "$prefix/$a"
    install -m 0755 "$tmp/$a.so" "$prefix/$a/.libsell_fps.so.new"
    mv -f "$prefix/$a/.libsell_fps.so.new" "$prefix/$a/libsell_fps.so"
    lib=$prefix/$a/libsell_fps.so
    # the path is JSON text: refuse one that would need escaping rather than write a broken manifest
    case $lib in *[\"\\]*) echo "unsupported path: $lib" >&2; exit 65 ;; esac
    cat > "$tmp/m.json" <<EOF
{
    "file_format_version": "1.2.0",
    "layer": {
        "name": "VK_LAYER_SELL_fps_$a",
        "type": "GLOBAL",
        "library_path": "$lib",
        "api_version": "1.3.0",
        "implementation_version": "1",
        "description": "Hoang Duc Sell Game HUD frame clock (draws nothing)",
        "functions": { "vkNegotiateLoaderLayerInterfaceVersion": "vkNegotiateLoaderLayerInterfaceVersion" },
        "enable_environment": { "SELL_FPS": "1" },
        "disable_environment": { "SELL_FPS_DISABLE": "1" }
    }
}
EOF
    install -m 0644 "$tmp/m.json" "$manifests/.sell_fps.$a.json.new"
    mv -f "$manifests/.sell_fps.$a.json.new" "$manifests/sell_fps.$a.json"
done
# an arch not built this time (cc -m32 stopped working): its old layer would stay loaded with an old
# VERSION — removed with its manifest (audit 6 R1#L5)
for m in "$manifests"/sell_fps.*.json; do
    [ -e "$m" ] || continue
    a=${m##*/sell_fps.}; a=${a%.json}
    case " ${archs[*]} " in *" $a "*) ;; *) rm -f -- "$m"; rm -rf -- "${prefix:?}/$a" ;; esac
done
for d in "$prefix"/*/; do
    [ -d "$d" ] || continue
    a=$(basename "$d")
    case " ${archs[*]} " in *" $a "*) ;; *) [ -f "$d/libsell_fps.so" ] && rm -rf -- "${d:?}" ;; esac
done
printf '%s\n' "$want" > "$prefix/.VERSION.new" && mv -f "$prefix/.VERSION.new" "$prefix/VERSION"
echo "installed: ${archs[*]}"
