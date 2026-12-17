import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.config
import "../../lib/crosshair.js" as C

// 6.135.1: the crosshair (docs/6.135.1-crosshair-overlay.md) — a click-through square on the Overlay
// layer (above fullscreen games), unanchored so the compositor centres it on the focused screen. Never
// takes the keyboard or the pointer; nothing goes into the game.
PanelWindow {
    id: win
    readonly property var cfg: Config.get("crosshair", ({}))
    readonly property var style: C.parse(String(cfg.code ?? "0;P")) ?? C.DEFAULT
    visible: C.shown(cfg, GameMode.active || GameHud.hasSource)
    screen: Quickshell.screens.find(s => s.name === Niri.focusedOutput) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-crosshair"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    mask: Region {}
    // even sides: the centre falls on a pixel corner, the middle of the screen
    implicitWidth: view.half * 2 + 2
    implicitHeight: view.half * 2 + 2

    CrosshairView { id: view; anchors.fill: parent; style: win.style }
}
