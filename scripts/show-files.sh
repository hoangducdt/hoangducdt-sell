#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
tool="${SELL_FILES_BINDIR:-$HOME/.local/bin}/sell-files"
chosen="$(xdg-mime query default inode/directory 2>/dev/null || true)"
case "$chosen" in
    dev.hoangducdt.sell.files.desktop) ;;
    org.kde.dolphin.desktop) ! command -v dolphin >/dev/null || exec dolphin --daemon ;;
    thunar.desktop) ! command -v thunar >/dev/null || exec thunar --daemon ;;
    nemo.desktop) ! command -v nemo >/dev/null || exec nemo --gapplication-service ;;
    org.gnome.Nautilus.desktop) ! command -v nautilus >/dev/null || exec nautilus --gapplication-service ;;
esac
[ -x "$tool" ] || bash "${SELL_FILES_BUILD:-$repo/scripts/files-build.sh}" >/dev/null 2>&1 || true
[ -x "$tool" ] || { ! command -v nautilus >/dev/null || exec nautilus --gapplication-service; }
exec "$tool" show --app "$repo/scripts/app.sh"
