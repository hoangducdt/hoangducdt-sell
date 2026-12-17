import QtQuick
import Quickshell
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services

// A drawer's full-screen layer window (dashboard, launcher, quick actions, network, system panel,
// switcher, wallpaper picker, AI) or a dialog's (polkit, Bluetooth pairing, session menu, key
// cheatsheet: they set WlrLayershell.layer / visible themselves): on the screen focused when it
// opened, under the bar (over a fullscreen window), keyboard while open, the panel blurred when
// the theme is translucent.
// The drawer sets open, layerNamespace and panelCard (its EdgePanel: shown, blurShape), and keeps its own
// click-outside / Escape handling (they differ). A drawer may set WlrLayershell.layer /
// keyboardFocus itself (the AI panel does).
PanelWindow {
    id: dw

    property bool open: false
    property string layerNamespace: "sell-drawer"
    property var panelCard: null

    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    // The screen is chosen when the window opens and kept while it is visible: with
    // focus-follows-mouse, moving to another monitor must not drag an open panel along.
    property string pinnedOutput: ""
    onFocusedOutputChanged: { if (!visible) pinnedOutput = focusedOutput; _pickScreen(); }
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput   // refresh on hide (a latch on show moved a shown surface: a binding loop)
    onPinnedOutputChanged: _pickScreen()
    // The screen is set, not bound: a window a LazyLoader made again (Settings → Features off, then on)
    // re-read its own binding while setting it — "Binding loop detected for property screen" (audit 10 R4#5)
    function _pickScreen(): void {
        const s = Quickshell.screens.find(x => x.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0];
        if (s && screen !== s) screen = s;
    }
    Connections { target: Quickshell; function onScreensChanged() { dw._pickScreen(); } }
    Component.onCompleted: { pinnedOutput = focusedOutput; _pickScreen(); }

    visible: open || (panelCard?.shown ?? false)
    color: "transparent"
    WlrLayershell.namespace: dw.layerNamespace
    WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top  // below the bar (bar floats over drawers)
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    // Frosted drawer when the theme is translucent (niri blurs behind the panel).
    BackgroundEffect.blurRegion: (panelCard?.shown ?? false) && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        // the panel plus the bar strips merged into it, blurred as one surface
        Region { regions: dw.panelCard ? [dw.panelCard.blurShape] : [] }   // the panel as drawn (ears, square attached corners)
    }
    anchors { top: true; bottom: true; left: true; right: true }
}
