import QtQuick
import Quickshell
import qs.config
import qs.services

// Edge hints (5.90, docs/5.90-offscreen-hints.md): on each screen, a small arrow at the left / right
// edge while columns of its active workspace sit past that edge (lib/niri.js viewOf); clicking it
// focuses the nearest one, which scrolls the view there. Off in Settings → Cửa sổ → Bố cục.
Scope {
    id: root
    // (a bool: the model is built again only when it turns — read straight from Config.get, every
    // Config.set made a new list; and none while niri doesn't tell where tiles sit (26.04): the
    // windows would never show — audit 8 R5#F7, R4#L1)
    readonly property bool on: Config.get("windows.edgeHints", true) && !ShellState.locked && Niri.viewSupported !== false
    Variants {
        model: root.on ? Quickshell.screens.reduce((a, s) => a.concat([{ screen: s, side: "left" }, { screen: s, side: "right" }]), []) : []
        EdgeHint {}
    }
}
