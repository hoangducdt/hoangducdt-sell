import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services
import qs.config
import "../../lib/gamehud.js" as H

// The Game HUD (5.72, docs/5.72-game-hud.md): a click-through card on the Overlay layer — above
// fullscreen games — sized to its content (not the whole screen), in the corner Settings picks, on
// the screen Settings picks (else the focused one). Never takes the keyboard or the pointer.
PanelWindow {
    id: win
    readonly property var cfg: GameHud.cfg
    screen: Quickshell.screens.find(s => s.name === H.outputFor(Config.portOf(cfg.output || ""), Quickshell.screens.map(x => x.name), Niri.focusedOutput)) ?? Quickshell.screens[0]
    visible: GameHud.visible
    color: "transparent"
    WlrLayershell.namespace: "sell-gamehud"
    WlrLayershell.layer: WlrLayer.Overlay
    WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    mask: Region {}
    // (only with a panel behind the boxes: blurring the game under bare outlines would hide it)
    BackgroundEffect.blurRegion: cfg.blur && cfg.opacity > 0 ? blur : null
    Region { id: blur; item: card; radius: Theme.rounding.small * win.cfg.scale }

    readonly property bool top: cfg.corner.indexOf("top") === 0
    readonly property bool left: cfg.corner.indexOf("left") > 0
    anchors { top: win.top; bottom: !win.top; left: win.left; right: !win.left }
    // over a fullscreen game: from the screen's edge; else clear of the bar / frame
    readonly property string out: screen ? screen.name : ""
    readonly property var ins: Niri.fullscreenOn(out) ? Theme.zeroInsets : Theme.insetsFor(out)
    margins { top: cfg.offsetY + ins.top; bottom: cfg.offsetY + ins.bottom; left: cfg.offsetX + ins.left; right: cfg.offsetX + ins.right }
    implicitWidth: card.implicitWidth
    implicitHeight: card.implicitHeight

    HudContent {
        id: card
        anchors.fill: parent
        // the focused window's title when the game is it (comm is cut at 15 bytes), else the game's own name
        game: GameHud.hasSource ? (Niri.focusedWindow?.title ?? GameHud.source?.exe ?? "") : (GameHud.source?.exe ?? "")
    }
}
