import QtQuick
import qs.components
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services
import qs.config
import "../../lib/gamehud.js" as H

PanelWindow {
    ScaleRepaint {}
    id: win
    readonly property var cfg: GameHud.cfg
    readonly property string followOutput: H.outputFor(Config.portOf(cfg.output || ""), Quickshell.screens.map(x => x.name), Niri.focusedOutput) ?? ""
    property string pinnedOutput: followOutput
    property bool hopping: false
    onFollowOutputChanged: if (!visible) pinnedOutput = followOutput; else if (followOutput !== pinnedOutput) hopping = true
    onVisibleChanged: if (!visible) { pinnedOutput = followOutput; if (hopping) Qt.callLater(() => hopping = false); }
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || followOutput)) ?? Quickshell.screens[0]
    visible: GameHud.visible && !hopping
    color: "transparent"
    WlrLayershell.namespace: "sell-gamehud"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    mask: Region {}
    BackgroundEffect.blurRegion: cfg.blur && cfg.opacity > 0 ? blur : null
    Region { id: blur; item: card; radius: Theme.rounding.small * win.cfg.scale }

    readonly property bool top: cfg.corner.indexOf("top") === 0
    readonly property bool left: cfg.corner.indexOf("left") > 0
    anchors { top: win.top; bottom: !win.top; left: win.left; right: !win.left }
    readonly property string out: screen ? screen.name : ""
    readonly property var ins: Niri.fullscreenOn(out) ? Theme.zeroInsets : Theme.insetsFor(out)
    margins { top: cfg.offsetY + ins.top; bottom: cfg.offsetY + ins.bottom; left: cfg.offsetX + ins.left; right: cfg.offsetX + ins.right }
    implicitWidth: card.implicitWidth
    implicitHeight: card.implicitHeight

    HudContent {
        id: card
        anchors.fill: parent
        game: GameHud.hasSource ? (Niri.focusedWindow?.title ?? GameHud.source?.exe ?? "") : (GameHud.source?.exe ?? "")
    }
}
