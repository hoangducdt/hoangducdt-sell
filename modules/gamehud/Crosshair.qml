import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.config
import "../../lib/crosshair.js" as C
import "../../lib/gameprofiles.js" as GP

// 6.135.1: the crosshair (docs/6.135.1-crosshair-overlay.md) — a click-through square on the Overlay
// layer (above fullscreen games), unanchored so the compositor centres it on the game's screen. Never
// takes the keyboard or the pointer; nothing goes into the game.
PanelWindow {
    id: win
    readonly property var cfg: GP.over(Config.get("crosshair", ({})), GameProfiles.crosshair)   // (6.147: the game's profile over it)
    readonly property var style: C.parse(String(cfg.code ?? "")) ?? C.DEFAULT
    visible: C.shown(cfg, GameMode.active || GameHud.hasSource) && !hopping
    // (the game's screen — one with a fullscreen window —, not merely the focused one: audit 10 R3#12)
    // (the screen latched while shown: a PanelWindow whose screen changes while shown breaks Qt 6.12's rule —
    // a segfault, audit 11 R3#6. Shown for a long time, so it hops: hidden on the old screen, shown again on
    // the new one once hidden)
    readonly property string followOutput: C.outputFor(Quickshell.screens.map(x => x.name), Niri.focusedOutput, n => Niri.fullscreenOn(n)) ?? ""
    property string pinnedOutput: followOutput
    property bool hopping: false
    onFollowOutputChanged: if (!visible) pinnedOutput = followOutput; else if (followOutput !== pinnedOutput) hopping = true
    onVisibleChanged: if (!visible) { pinnedOutput = followOutput; if (hopping) Qt.callLater(() => hopping = false); }
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || followOutput)) ?? Quickshell.screens[0]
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
