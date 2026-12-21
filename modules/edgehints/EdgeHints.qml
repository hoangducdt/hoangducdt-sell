import QtQuick
import Quickshell
import qs.config
import qs.services

Scope {
    id: root
    readonly property bool on: Config.get("windows.edgeHints", true) && !ShellState.locked && Niri.viewSupported !== false
    Variants {
        model: root.on ? Quickshell.screens.reduce((a, s) => a.concat([{ screen: s, side: "left" }, { screen: s, side: "right" }]), []) : []
        EdgeHint {}
    }
}
