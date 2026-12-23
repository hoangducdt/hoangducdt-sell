import QtQuick
import qs.components
import Quickshell
import Quickshell.Wayland
import qs.services
import qs.config
import "../../lib/crosshair.js" as C
import "../../lib/gameprofiles.js" as GP

PanelWindow {
    ScaleRepaint {}
    id: win
    readonly property var cfg: GP.over(Config.get("crosshair", ({})), GameProfiles.crosshair)
    readonly property var style: C.parse(String(cfg.code ?? "")) ?? C.DEFAULT
    visible: C.shown(cfg, GameMode.active || GameHud.hasSource) && !hopping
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
    implicitWidth: view.half * 2 + 2
    implicitHeight: view.half * 2 + 2

    CrosshairView { id: view; anchors.fill: parent; style: win.style }
}
