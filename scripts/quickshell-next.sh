#!/usr/bin/env bash
# quickshell-next.sh — inside an Arch Linux container, as root: install Quickshell's build dependencies,
# build upstream master the way Arch builds its package (CMake flags of its PKGBUILD), install it, then
# start the shell with it (scripts/smoke-headless.sh). Used by .github/workflows/quickshell-next.yml;
# on a dev machine, the same thing in a throwaway container (the repo mounted read-only):
#   docker run --rm -v "$PWD:/src:ro" archlinux:latest /src/scripts/quickshell-next.sh
# (qt6-multimedia, qt6-virtualkeyboard: modules the shell imports.)
# QS_REF: a branch, tag or commit instead of master.
set -euo pipefail
[ "$(id -u)" = 0 ] && [ -f /.dockerenv ] || [ -n "${GITHUB_ACTIONS:-}" ] || { echo "quickshell-next: run it in a container (see the header)" >&2; exit 2; }
repo="$(cd "$(dirname "$0")/.." && pwd)"
pacman -Syu --noconfirm --needed git gcc pkgconf cmake ninja cli11 qt6-shadertools spirv-tools vulkan-headers \
    wayland-protocols cpptrace jemalloc libdrm libglvnd libpipewire libxcb mesa pam polkit qt6-base \
    qt6-declarative qt6-svg qt6-wayland wayland hicolor-icon-theme cage dbus \
    qt6-multimedia qt6-virtualkeyboard >/dev/null
src="$(mktemp -d)"
# upstream first, then its GitHub mirror (same commits); each tried again — a server answering 5xx for a
# while turned the weekly run red (audit 7, audit 10 R3#4)
cloned=
for try in 1 2 3; do
    for url in https://git.outfoxxed.me/quickshell/quickshell.git https://github.com/quickshell-mirror/quickshell.git; do
        rm -rf "$src"; mkdir -p "$src"
        if git clone -q "$url" "$src" 2>/dev/null; then cloned=$url; break 2; fi
        echo "quickshell-next: clone of $url failed (try $try)"
    done
    sleep $((try * 20))
done
[ -n "$cloned" ] || { echo "quickshell-next: no source reachable" >&2; exit 1; }
git -C "$src" checkout -q "${QS_REF:-master}"
git -C "$src" log -1 --format='quickshell %H (%cs)'
cmake -S "$src" -B "$src/build" -G Ninja -D CMAKE_BUILD_TYPE=RelWithDebInfo \
    -D CMAKE_INSTALL_PREFIX=/usr -D INSTALL_QML_PREFIX=lib/qt6/qml >/dev/null
cmake --build "$src/build" >/dev/null
cmake --install "$src/build" >/dev/null
SMOKE_LOG="${SMOKE_LOG:-$(mktemp -t smoke.XXXXXX.log)}" "$repo/scripts/smoke-headless.sh" "${SMOKE_SECS:-40}"
