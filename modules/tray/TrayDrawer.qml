import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Services.SystemTray
import Quickshell.Widgets
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.theme
import qs.services
import qs.components
import "../../lib/traytip.js" as TT

// Tray app menu as a drawer: pointing at a tray icon slides the app's own menu (DBusMenu)
// out of the bar under the icon, like the other panels; leaving icon and menu closes it.
// Sub-menus open in place as a stack. Above the menu: what the app says when pointed at (its
// tooltip: title + description, lib/traytip.js) — alone for an app without a menu (3.21).
PanelWindow {
    id: root

    readonly property bool open: ShellState.openPanel === "tray" && !!ShellState.trayItem
    property var stack: []
    readonly property var current: stack.length ? stack[stack.length - 1] : (ShellState.trayItem?.menu ?? null)

    // (live: an app updates its tooltip — sync progress, the song playing)
    readonly property var tip: TT.info(ShellState.trayItem)
    readonly property bool hasMenu: ShellState.trayItem?.hasMenu ?? false
    function close(): void { if (ShellState.openPanel === "tray") ShellState.close(); }
    // Themed icon names that don't exist would render Qt's magenta "missing" pattern: drop them.
    function resolveIcon(src: string): string {
        if (!src) return "";
        if (src.startsWith("image://icon/")) return Quickshell.iconPath(src.slice(13).split("?")[0], true);
        return src;
    }
    Connections {
        target: ShellState
        function onTrayItemChanged() {
            root.stack = [];
            root.ready = false;
            // Prefetched menu: already complete, open at once (after the opener rebinds).
            Qt.callLater(() => { if (root.itemCount > 0) { settle.stop(); root.ready = true; } });
        }
    }

    // Close shortly after the pointer has left both the icon and the menu.
    // (Opened by IPC without the pointer: stays until another panel opens or Esc.)
    readonly property bool hovered: ShellState.trayIconHovered || panelHover.hovered
    property bool pointerSeen: false
    onHoveredChanged: {
        if (hovered) { pointerSeen = true; closeTimer.stop(); }
        else if (pointerSeen) closeTimer.restart();
    }
    onOpenChanged: {
        if (open) { pointerSeen = hovered; Qt.callLater(() => { if (root.open && root.itemCount > 0) { settle.stop(); root.ready = true; } }); }
        else { stack = []; ready = false; settle.stop(); }
    }
    Timer { id: closeTimer; interval: 350; onTriggered: if (!root.hovered) root.close() }

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === ShellState.trayScreen) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-tray"
    WlrLayershell.layer: Niri.fullscreen ? WlrLayer.Overlay : WlrLayer.Top  // below the bar (bar floats over drawers)
    exclusionMode: ExclusionMode.Ignore
    // Frosted drawer when the theme is translucent (niri blurs behind the panel).
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? cardBlur : null
    Region {
        id: cardBlur
        // the panel plus the bar strips merged into it, blurred as one surface
        Region { regions: [card.blurShape] }   // the panel as drawn (ears, square attached corners)
    }
    anchors { top: true; bottom: true; left: true; right: true }
    mask: Region { item: card.panel }

    QsMenuOpener { id: opener; menu: root.current }

    // Prefetch: menus are only fetched over DBus while something references them, and some
    // apps answer slowly. Keep an opener on every tray item so the root menu is already loaded
    // (and kept in sync) by the time the pointer reaches the icon.
    Instantiator {
        model: SystemTray.items
        delegate: QsMenuOpener {
            required property SystemTrayItem modelData
            menu: modelData.hasMenu ? modelData.menu : null
        }
    }

    // The DBusMenu loads asynchronously (items arrive one by one): slide out only once the menu
    // has entries and stopped growing, so an empty or half-filled box never shows.
    readonly property int itemCount: {
        const c = opener.children;
        return !c ? 0 : c.values !== undefined ? c.values.length : (c.length ?? 0);
    }
    property bool ready: false
    // (sub-menus swap entries while already open: only the root menu gates the slide-out)
    onItemCountChanged: { if (itemCount > 0) settle.restart(); else if (!stack.length) { settle.stop(); ready = false; } }
    Timer { id: settle; interval: 80; onTriggered: root.ready = root.itemCount > 0 }

    EdgePanel {
        id: card
        // slides out of the bar's edge, next to the icon
        edges: [Theme.barEdgeFor(ShellState.trayScreen)]   // that screen's own bar edge
        align: "at"
        at: ShellState.trayX
        // (an app without a menu: its tooltip at once, nothing to wait for)
        open: root.open && (root.ready || !root.hasMenu)
        padding: 0
        // Fit the menu: as wide as the longest entry (within sane bounds).
        panelWidth: Math.max(200, Math.min(340, col.implicitWidth + Theme.padding.normal * 2))
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.normal * 2)

        HoverHandler { id: panelHover }

        ColumnLayout {
            id: col
            anchors.left: parent.left
            anchors.right: parent.right
            anchors.top: parent.top
            anchors.margins: Theme.padding.normal
            spacing: 2

            // the app's hover text (root menu only)
            RowLayout {
                id: tipRow
                visible: root.stack.length === 0 && root.tip.title !== ""
                Layout.fillWidth: true
                Layout.leftMargin: Theme.padding.normal
                Layout.rightMargin: Theme.padding.normal
                Layout.topMargin: 4
                Layout.bottomMargin: 4
                spacing: Theme.spacing.normal
                IconImage {
                    Layout.alignment: Qt.AlignTop
                    implicitSize: 22
                    source: TT.iconSource(ShellState.trayItem?.icon ?? "")
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 1
                    StyledText {
                        Layout.fillWidth: true
                        text: root.tip.title
                        textFormat: Text.PlainText
                        font.weight: Font.Bold
                        wrapMode: Text.Wrap
                        maximumLineCount: 2
                        elide: Text.ElideRight
                    }
                    StyledText {
                        visible: root.tip.app !== ""
                        Layout.fillWidth: true
                        text: root.tip.app
                        textFormat: Text.PlainText
                        size: "small"
                        color: Theme.colors.m3outline
                        elide: Text.ElideRight
                    }
                    StyledText {
                        visible: root.tip.body !== ""
                        Layout.fillWidth: true
                        text: root.tip.body
                        textFormat: Text.PlainText
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                        wrapMode: Text.Wrap
                        maximumLineCount: 8
                        elide: Text.ElideRight
                    }
                }
            }
            Rectangle {
                visible: tipRow.visible && root.hasMenu && root.itemCount > 0
                Layout.fillWidth: true
                Layout.topMargin: 2
                Layout.bottomMargin: 4
                implicitHeight: 1
                color: Theme.colors.m3outlineVariant
            }
            // Back row inside a sub-menu
            MenuRow {
                visible: root.stack.length > 0
                label: I18n.tr("Quay lại")
                leading: "arrow_back"
                onActivated: root.stack = root.stack.slice(0, -1)
            }
            Repeater {
                model: opener.children
                Item {
                    id: entry
                    required property var modelData
                    Layout.fillWidth: true
                    implicitHeight: modelData.isSeparator ? 9 : row.implicitHeight
                    implicitWidth: modelData.isSeparator ? 0 : row.implicitWidth
                    Rectangle {
                        visible: entry.modelData.isSeparator
                        anchors.verticalCenter: parent.verticalCenter
                        anchors.left: parent.left
                        anchors.right: parent.right
                        anchors.margins: Theme.padding.small
                        height: 1
                        color: Theme.colors.m3outlineVariant
                    }
                    MenuRow {
                        id: row
                        visible: !entry.modelData.isSeparator
                        anchors.left: parent.left
                        anchors.right: parent.right
                        label: entry.modelData.text ?? ""
                        iconSource: root.resolveIcon(entry.modelData.icon ?? "")
                        dim: !entry.modelData.enabled
                        check: entry.modelData.buttonType === QsMenuButtonType.None ? -1 : entry.modelData.checkState === Qt.Checked ? 1 : 0
                        radio: entry.modelData.buttonType === QsMenuButtonType.RadioButton
                        more: entry.modelData.hasChildren
                        onActivated: {
                            if (!entry.modelData.enabled) return;
                            if (entry.modelData.hasChildren) { root.stack = root.stack.concat([entry.modelData]); return; }
                            entry.modelData.triggered();
                            root.close();
                        }
                    }
                }
            }
        }
    }

    component MenuRow: Item {
        id: r
        property string label
        property string iconSource: ""
        property string leading: ""
        property bool dim: false
        property int check: -1
        property bool radio: false
        property bool more: false
        signal activated
        implicitHeight: 34
        implicitWidth: rowL.implicitWidth + Theme.padding.normal * 2
        Layout.fillWidth: true

        StyledRect {
            anchors.fill: parent
            radius: Theme.rounding.normal
            color: hover.hovered && !r.dim ? Qt.alpha(Theme.colors.m3primary, 0.14) : "transparent"
        }
        RowLayout {
            id: rowL
            anchors.fill: parent
            anchors.leftMargin: Theme.padding.normal
            anchors.rightMargin: Theme.padding.normal
            spacing: Theme.spacing.normal
            MaterialIcon {
                visible: r.check >= 0 || r.leading !== ""
                icon: r.leading !== "" ? r.leading : r.radio ? (r.check === 1 ? "radio_button_checked" : "radio_button_unchecked")
                    : (r.check === 1 ? "check_box" : "check_box_outline_blank")
                font.pixelSize: 16
                color: Theme.colors.m3primary
            }
            IconImage {
                visible: r.iconSource !== "" && r.check < 0 && r.leading === ""
                implicitSize: 16
                source: r.iconSource
            }
            StyledText {
                Layout.fillWidth: true
                text: r.label.replace(/_(?=\S)/g, "").toUpperCase()   // strip mnemonics
                font.letterSpacing: 1.2
                font.weight: Font.DemiBold
                size: "small"
                color: r.dim ? Theme.colors.m3outline : Theme.colors.m3onSurface
                elide: Text.ElideRight
            }
            MaterialIcon { visible: r.more; icon: "chevron_right"; font.pixelSize: 16; color: Theme.colors.m3onSurfaceVariant }
        }
        HoverHandler { id: hover; cursorShape: r.dim ? Qt.ArrowCursor : Qt.PointingHandCursor }
        TapHandler { onTapped: { Sounds.play("tick"); r.activated(); } }
    }
}
