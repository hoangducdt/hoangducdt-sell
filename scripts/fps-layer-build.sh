#!/usr/bin/env bash
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
code=$here/../native/fps-layer
src=${SELL_FPS_SRC:-$code/sell_fps.c}
data=${XDG_DATA_HOME:-$HOME/.local/share}
prefix=$data/hoangducdt/fps-layer
manifests=$data/vulkan/implicit_layer.d
check=0 remove=0
while [ $# -gt 0 ]; do
    case $1 in
        --prefix) prefix=$2; shift 2 ;;
        --manifests) manifests=$2; shift 2 ;;
        --check) check=1; shift ;;
        --uninstall) remove=1; shift ;;
        *) echo "unknown argument: $1" >&2; exit 64 ;;
    esac
done
case $prefix in /*) ;; *) prefix=$PWD/$prefix ;; esac
case $manifests in /*) ;; *) manifests=$PWD/$manifests ;; esac
if [ "$remove" = 1 ]; then
    rm -f -- "$manifests"/sell_fps.*.json "$manifests"/.sell_fps.*.json.new
    rm -rf -- "${prefix:?}"
    exit 0
fi
cc=${CC:-cc}
want=$(cat "$src" "$code/shared.h" "$code/outside.h" "$code/sell_fps_x11.c" "$code/sell_fps_wayland.c" "$code"/protocols/*.xml "${BASH_SOURCE[0]}" | sha256sum | cut -d' ' -f1)

readers() {
    local r found=()
    [ "$(cat "$prefix/VERSION" 2>/dev/null)" = "$want" ] || return 0
    for r in x11 wayland; do [ -x "$prefix/sell-fps-$r" ] && found+=("$r"); done
    [ ${#found[@]} = 0 ] || echo "${found[*]}"
}

if [ "$check" = 1 ]; then
    trap readers EXIT
    if [ ! -f "$prefix/x86_64/libsell_fps.so" ] || [ ! -f "$manifests/sell_fps.x86_64.json" ]; then echo missing; exit 2; fi
    if [ "$(cat "$prefix/VERSION" 2>/dev/null)" != "$want" ]; then echo stale; exit 1; fi
    for m in "$manifests"/sell_fps.*.json; do
        [ -e "$m" ] || continue
        a=${m##*/sell_fps.}; a=${a%.json}
        [ -f "$prefix/$a/libsell_fps.so" ] || { echo stale; exit 1; }
    done
    if [ -x "$prefix/sell-fps-x11" ] && [ -x "$prefix/sell-fps-wayland" ]; then echo ok; else echo partial; fi
    exit 0
fi

if ! command -v "$cc" >/dev/null 2>&1; then echo "missing compiler"; exit 4; fi
headers=1
"$cc" -E -x c - <<< '#include <vulkan/vk_layer.h>' >/dev/null 2>&1 || headers=0

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
# shellcheck disable=SC2054
flags=(-std=gnu11 -O2 -fPIC -shared -fvisibility=hidden -Wall -Wextra -pthread -Wl,--no-undefined -Wl,-z,defs)
[ "${SELL_FPS_WERROR:-0}" = 1 ] && flags+=(-Werror)
archs=()
if [ "$headers" = 1 ] && ! "$cc" "${flags[@]}" -o "$tmp/x86_64.so" "$src" 2>"$tmp/err"; then
    echo "build failed: $(tail -n 5 "$tmp/err" | tr '\n' ' ')"; exit 5
fi
if [ "$headers" = 1 ]; then
    archs=(x86_64)
    if "$cc" -m32 "${flags[@]}" -o "$tmp/x86.so" "$src" 2>/dev/null; then archs+=(x86); fi
fi
outside=(-std=gnu11 -O2 -Wall -Wextra)
[ "${SELL_FPS_WERROR:-0}" = 1 ] && outside+=(-Werror)
"$cc" "${outside[@]}" -o "$tmp/sell-fps-x11" "$code/sell_fps_x11.c" -lxcb -lxcb-present -lxcb-res 2>"$tmp/x11.err" || rm -f "$tmp/sell-fps-x11"
wayland_reader() {
    local x b glue=()
    command -v wayland-scanner >/dev/null 2>&1 || return 1
    mkdir "$tmp/glue"
    for x in "$code"/protocols/*.xml; do
        b=$tmp/glue/$(basename "$x" .xml)
        wayland-scanner client-header "$x" "$b.h" && wayland-scanner private-code "$x" "$b.c" || return 1
        glue+=("$b.c")
    done
    "$cc" "${outside[@]}" -I"$tmp/glue" -o "$tmp/sell-fps-wayland" "$code/sell_fps_wayland.c" "${glue[@]}" -lwayland-client -lgbm
}
wayland_reader 2>"$tmp/wayland.err" || rm -f "$tmp/sell-fps-wayland"
if [ "${SELL_FPS_WERROR:-0}" = 1 ] && grep -h 'error:' "$tmp/x11.err" "$tmp/wayland.err" >&2; then echo "build failed: a reader"; exit 5; fi

mkdir -p "$manifests" "$prefix"
for a in "${archs[@]}"; do
    mkdir -p "$prefix/$a"
    install -m 0755 "$tmp/$a.so" "$prefix/$a/.libsell_fps.so.new"
    mv -f "$prefix/$a/.libsell_fps.so.new" "$prefix/$a/libsell_fps.so"
    lib=$prefix/$a/libsell_fps.so
    case $lib in *[\"\\]*) echo "unsupported path: $lib" >&2; exit 65 ;; esac
    cat > "$tmp/m.json" <<EOF
{
    "file_format_version": "1.2.0",
    "layer": {
        "name": "VK_LAYER_SELL_fps_$a",
        "type": "GLOBAL",
        "library_path": "$lib",
        "api_version": "1.4.0",
        "implementation_version": "1",
        "description": "Hoang Duc Sell Game HUD frame clock (draws nothing)",
        "functions": { "vkNegotiateLoaderLayerInterfaceVersion": "vkNegotiateLoaderLayerInterfaceVersion" },
        "disable_environment": { "SELL_FPS_DISABLE": "1" }
    }
}
EOF
    install -m 0644 "$tmp/m.json" "$manifests/.sell_fps.$a.json.new"
    mv -f "$manifests/.sell_fps.$a.json.new" "$manifests/sell_fps.$a.json"
done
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
for r in sell-fps-x11 sell-fps-wayland; do
    if [ -f "$tmp/$r" ]; then
        install -m 0755 "$tmp/$r" "$prefix/.$r.new" && mv -f "$prefix/.$r.new" "$prefix/$r"
    else
        rm -f -- "$prefix/$r"
    fi
done
printf '%s\n' "$want" > "$prefix/.VERSION.new" && mv -f "$prefix/.VERSION.new" "$prefix/VERSION"
if [ "$headers" = 0 ]; then echo "missing vulkan-headers"; exit 3; fi
echo "installed: ${archs[*]}"
