#!/usr/bin/env bash
# Find app icons that make Quickshell's IconImage print warnings (e.g. qt.svg.draw, 4.26): each icon
# is loaded on its own in a small throwaway qs instance — the same path the shell uses
# (image://icon → QIcon), which plain `qml`/Image doesn't reproduce.
#   dev/icon-probe.sh [size] [icon…]   size: the IconImage's size (default 36); no icons → every
#                                     Icon= of the installed .desktop files
# Prints "<icon> <warning lines>" for each icon that warned. Opens a small window per icon (~3 s each):
# run it in a session you don't mind windows in (or the nested niri: scripts/dev-nested.sh).
# Pass a size of 0 to see what an IconImage created without a size does.
set -euo pipefail
size="${1:-36}"; shift || true
for t in qs timeout; do command -v "$t" >/dev/null || { echo "thiếu $t" >&2; exit 1; }; done
dir="$(mktemp -d)"; trap 'rm -rf "$dir"' EXIT
cat > "$dir/shell.qml" <<EOF
import QtQuick
import Quickshell
import Quickshell.Widgets
ShellRoot {
    FloatingWindow {
        implicitWidth: 120; implicitHeight: 120
        IconImage { x: 4; y: 4; implicitSize: $size; source: Quickshell.iconPath(Quickshell.env("PROBE_ICON"), "application-x-executable") }
    }
}
EOF
if [ $# -gt 0 ]; then printf '%s\n' "$@"; else
    for d in /usr/share/applications "$HOME/.local/share/applications" /var/lib/flatpak/exports/share/applications; do
        grep -h '^Icon=' "$d"/*.desktop 2>/dev/null || true
    done | cut -d= -f2- | sort -u
fi | while IFS= read -r icon; do
    [ -n "$icon" ] || continue
    PROBE_ICON="$icon" timeout 3 qs -n -p "$dir/shell.qml" > "$dir/log" 2>&1 || true
    n=$(grep -cE 'WARN|ERROR' "$dir/log" || true)
    [ "$n" = 0 ] || echo "$icon $n"
done
