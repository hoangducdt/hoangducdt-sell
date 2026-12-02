#!/usr/bin/env bash
# Chạy một niri lồng (cửa sổ) với sell bên trong. Không ảnh hưởng phiên hiện tại.
# Trong cửa sổ lồng, phím Mod = Alt.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
command -v qs >/dev/null || { echo "Chưa cài quickshell: chạy scripts/install-deps.sh" >&2; exit 1; }
"$repo/scripts/link.sh" >/dev/null
exec env -u NIRI_SOCKET niri -c "$repo/dev/niri-nested.kdl"
