import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services
import qs.components
import "../../lib/niri.js" as N

// Alt+Tab window switcher (most-recently-used order). niri binds Alt+Tab / Alt+Shift+Tab to
// `switcher next|prev`; releasing Alt focuses the selected window, Esc cancels.
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "switcher"
    property var list: []
    property int index: 0
    readonly property string focusedOutput: Niri.focusedOutput ?? ""
    // The screen is chosen when the window opens and kept while it is visible: with
    // focus-follows-mouse, moving to another monitor must not drag an open panel along.
    property string pinnedOutput: ""
    onFocusedOutputChanged: if (!visible) pinnedOutput = focusedOutput
    onVisibleChanged: if (!visible) pinnedOutput = focusedOutput   // refresh on hide (a latch on show moved a shown surface: a binding loop)

    // The release of Alt is only delivered if Alt was still held when we got keyboard focus
    // (opening goes through a spawned `qs ipc` call). A quick tap may release it earlier, so
    // commit automatically shortly after the last Tab unless a key event shows Alt is still down.
    property bool altSeen: false
    Timer { id: autoCommit; interval: 900; onTriggered: if (win.open && !win.altSeen) win.commit() }
    function step(d: int): void {
        autoCommit.restart();
        if (!open) {
            altSeen = false;
            list = N.mruWindows(Niri.windows);
            if (list.length === 0) return;
            index = list.length > 1 ? (d > 0 ? 1 : list.length - 1) : 0;
            ShellState.toggle("switcher", "");
            return;
        }
        if (list.length) index = (index + d + list.length) % list.length;
    }
    function commit(): void {
        const w = list[index];
        ShellState.close();
        if (w) Niri.action("focus-window", "--id", String(w.id));
    }
    function iconFor(w: var): string {
        const e = DesktopEntries.heuristicLookup(w.app_id ?? "");
        return Quickshell.iconPath(e?.icon ?? w.app_id ?? "", "application-x-executable");
    }

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === (pinnedOutput || focusedOutput)) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-switcher"
    WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.Exclusive : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    // Frosted drawer when the theme is translucent (niri blurs behind the panel).
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        // the panel plus the bar strips merged into it, blurred as one surface
        Region { regions: [card.blurShape] }   // the panel as drawn (ears, square attached corners)
        Region { x: card.stripX0; y: 0; width: Math.max(0, card.stripX1 - card.stripX0); height: card.merging ? card.clearTop : 0 }
    }
    anchors { top: true; bottom: true; left: true; right: true }

    Item {
        anchors.fill: parent
        focus: win.open
        Keys.onReleased: e => {
            if (e.key === Qt.Key_Alt || e.key === Qt.Key_Meta || e.key === Qt.Key_Super_L || e.key === Qt.Key_Super_R) win.commit();
        }
        Keys.onPressed: e => {
            if (e.modifiers & (Qt.AltModifier | Qt.MetaModifier)) win.altSeen = true;
            if (e.key === Qt.Key_Escape) { ShellState.close(); e.accepted = true; }
            else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { win.commit(); e.accepted = true; }
            else if (e.key === Qt.Key_Right || e.key === Qt.Key_Tab) { win.step(1); e.accepted = true; }
            else if (e.key === Qt.Key_Left || e.key === Qt.Key_Backtab) { win.step(-1); e.accepted = true; }
        }
    }
    MouseArea { anchors.fill: parent; onClicked: ShellState.close() }

    EdgePanel {
        id: card
        edges: ["top"]
        open: win.open
        padding: Theme.padding.large
        panelWidth: Math.min(width - 120, row.implicitWidth + Theme.padding.large * 2)
        panelHeight: 170

        ListView {
            id: row
            anchors.fill: parent
            orientation: ListView.Horizontal
            spacing: Theme.spacing.normal
            implicitWidth: Math.max(1, contentWidth)
            model: win.list
            currentIndex: win.index
            highlightMoveDuration: 120
            clip: true
            delegate: StyledRect {
                id: cell
                required property var modelData
                required property int index
                readonly property bool sel: index === win.index
                width: 150
                height: row.height
                radius: Theme.rounding.large
                color: sel ? Qt.alpha(Theme.colors.m3primary, 0.2) : Theme.colors.m3surfaceContainerHigh
                border.width: sel ? 2 : 0
                border.color: Theme.colors.m3primary
                ColumnLayout {
                    anchors.fill: parent
                    anchors.margins: Theme.padding.normal
                    spacing: 6
                    IconImage { Layout.alignment: Qt.AlignHCenter; implicitSize: 56; source: win.iconFor(cell.modelData) }
                    StyledText { Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; text: cell.modelData.title ?? ""; size: "small"; elide: Text.ElideRight; maximumLineCount: 2; wrapMode: Text.Wrap }
                    StyledText { Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; text: cell.modelData.app_id ?? ""; size: "small"; color: Theme.colors.m3outline; elide: Text.ElideRight }
                }
                MouseArea { anchors.fill: parent; onClicked: { win.index = cell.index; win.commit(); } }
            }
        }
    }
}
