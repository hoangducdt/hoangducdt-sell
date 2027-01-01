import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services

PanelWindow {
    ScaleRepaint {}
    FocusKeeper { active: dw.open }
    id: dw

    property bool open: false
    property string layerNamespace: "sell-drawer"
    property var panelCard: null

    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    property string pinnedOutput: ""
    onFocusedOutputChanged: { if (!visible) pinnedOutput = focusedOutput; _pickScreen(); }
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput
    onPinnedOutputChanged: _pickScreen()
    function _pickScreen(): void {
        const s = Quickshell.screens.find(x => x.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0];
        if (s && screen !== s) screen = s;
    }
    Connections { target: Quickshell; function onScreensChanged() { dw._pickScreen(); } }
    Component.onCompleted: { pinnedOutput = focusedOutput; _pickScreen(); }

    visible: open || (panelCard?.shown ?? false)
    color: "transparent"
    WlrLayershell.namespace: dw.layerNamespace
    WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    BackgroundEffect.blurRegion: (panelCard?.shown ?? false) && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        Region { regions: dw.panelCard ? [dw.panelCard.blurShape] : [] }
    }
    anchors { top: true; bottom: true; left: true; right: true }
}
