import QtQuick
import Quickshell
import qs.config
import qs.services

// Edge hints (5.90, docs/5.90-offscreen-hints.md): on each screen, a small arrow at the left / right
// edge while columns of its active workspace sit past that edge (lib/niri.js viewOf); clicking it
// focuses the nearest one, which scrolls the view there. Off in Settings → Cửa sổ → Bố cục.
Scope {
    Variants {
        model: Config.get("windows.edgeHints", true) && !ShellState.locked
            ? Quickshell.screens.reduce((a, s) => a.concat([{ screen: s, side: "left" }, { screen: s, side: "right" }]), []) : []
        EdgeHint {}
    }
}
