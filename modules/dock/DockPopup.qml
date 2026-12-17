import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import Quickshell.Wayland
import Quickshell.Wayland._BackgroundEffect
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/dock.js" as D

// 6.86.2: the apps behind the dock's "…" button (6.86.3: a folder's) as a grid of tiles, sliding out
// from the dock's edge beside the button. Click: focus (cycles windows) or launch · middle: new
// instance · right: that app's dock menu.
PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "dockpopup" && !!ShellState.dockItem
    readonly property var item: ShellState.dockItem
    readonly property var apps: item?.items ?? []
    readonly property int columns: Math.max(1, Math.min(5, apps.length))
    readonly property int tileW: 88

    function close(): void { ShellState.close(); }

    visible: open || card.shown
    screen: Quickshell.screens.find(s => s.name === ShellState.panelScreen) ?? Quickshell.screens[0]
    color: "transparent"
    WlrLayershell.namespace: "sell-dockpopup"
    // under the dock (Overlay): it draws the dock's shape with its own, the dock's icons on top (DockMerge)
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.keyboardFocus: open ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? (merge.active ? merge.blur : card.blurShape) : null
    anchors { top: true; bottom: true; left: true; right: true }

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.close() }

    DockMerge { id: merge; panelCard: card }

    EdgePanel {
        id: card
        drawShape: !merge.active
        edges: [Theme.dockEdgeFor(ShellState.panelScreen)]
        align: "at"
        at: ShellState.dockX   // centred on the clicked icon (the merged outline may reach past the dock)
        // out of the dock's outer edge, joined to it (not from the screen edge over the dock)
        lift: Math.max(0, (ShellState.dockSpans[ShellState.panelScreen]?.reach ?? 0) - (insets[from] ?? 0))
        open: win.open
        padding: Theme.padding.normal
        panelWidth: win.columns * (win.tileW + grid.columnSpacing) - grid.columnSpacing + Theme.padding.normal * 2
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.normal * 2)

        ColumnLayout {
            id: col
            anchors.left: parent.left
            anchors.right: parent.right
            spacing: Theme.spacing.small

            StyledText {
                Layout.fillWidth: true
                Layout.margins: Theme.padding.small
                text: win.item?.name ?? I18n.tr("Ứng dụng khác")
                font.weight: Font.Bold
                elide: Text.ElideRight
            }
            Grid {
                id: grid
                columns: win.columns
                columnSpacing: Theme.spacing.small
                rowSpacing: Theme.spacing.small

                Repeater {
                    model: win.apps
                    StyledRect {
                        id: tile
                        required property var modelData
                        readonly property bool isFolder: modelData.kind === "folder"   // (a folder pushed behind "…")
                        readonly property var entry: isFolder ? null : Apps.lookup(modelData.appId)
                        readonly property int count: modelData.windows?.length ?? 0
                        width: win.tileW
                        height: 84
                        radius: Theme.rounding.normal
                        color: modelData.focused ? Qt.alpha(Theme.colors.m3primary, 0.18)
                             : mouse.containsMouse ? Qt.alpha(Theme.colors.m3onSurface, 0.08) : "transparent"
                        border.width: modelData.urgent ? 2 : 0
                        border.color: Theme.colors.m3error

                        IconImage {
                            id: icon
                            anchors.horizontalCenter: parent.horizontalCenter
                            y: 8
                            implicitSize: 40
                            visible: !tile.isFolder
                            source: tile.isFolder ? "" : Icons.path(tile.entry?.icon ?? tile.modelData.appId, "application-x-executable")
                        }
                        MaterialIcon {
                            visible: tile.isFolder
                            anchors.centerIn: icon
                            icon: "folder"
                            fill: 1
                            font.pixelSize: 36
                        }
                        // running: a dot under the icon, as on the dock
                        StyledRect {
                            visible: tile.count > 0
                            anchors.horizontalCenter: parent.horizontalCenter
                            anchors.top: icon.bottom
                            anchors.topMargin: 2
                            width: tile.modelData.focused ? 14 : 4
                            height: 4
                            radius: 2
                            color: tile.modelData.focused ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3onSurface, 0.6)
                        }
                        StyledText {
                            anchors.left: parent.left
                            anchors.right: parent.right
                            anchors.bottom: parent.bottom
                            anchors.margins: 4
                            horizontalAlignment: Text.AlignHCenter
                            text: tile.isFolder ? tile.modelData.name : tile.entry?.name ?? tile.modelData.appId
                            size: "small"
                            elide: Text.ElideRight
                        }
                        MouseArea {
                            id: mouse
                            anchors.fill: parent
                            hoverEnabled: true
                            acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
                            cursorShape: Qt.PointingHandCursor
                            onClicked: m => {
                                if (tile.isFolder) { ShellState.showDockPopup(tile.modelData, ShellState.dockX, ShellState.panelScreen); return; }
                                if (m.button === Qt.RightButton) {
                                    ShellState.showDockMenu(tile.modelData, ShellState.dockX, ShellState.panelScreen);
                                    return;
                                }
                                win.close();
                                // only through the desktop entry: an app_id is not a program to run (audit 9)
                                if (m.button === Qt.MiddleButton || tile.count === 0) {
                                    if (tile.entry) Apps.exec(tile.entry, null);
                                    return;
                                }
                                const id = D.pickWindow(tile.modelData, Niri.focusedWindow?.id ?? -1);
                                if (id !== null) Niri.focusWindow(id);
                            }
                        }
                    }
                }
            }
        }
    }
}
