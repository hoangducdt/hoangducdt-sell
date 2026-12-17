import QtQuick
import Quickshell
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/wsops.js" as O

// Open windows on this screen's active workspace, as app icons in column order.
// Click focuses, middle click closes, right click opens the window menu (maximize, float,
// fullscreen, close, force-kill), hover previews the window (BarWindows) or shows its title
// (BarInfo), drag reorders tiled columns on the workspace.
Item {
    id: root

    required property string screenName
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property bool vertical: Theme.barVerticalFor(root.screenName)
    readonly property var wins: Niri.activeWindows(screenName)
    readonly property bool shown: wins.length > 0
    visible: shown
    implicitWidth: grid.implicitWidth
    implicitHeight: grid.implicitHeight

    property var dragWin: null
    property var dropWin: null
    function cellAt(x: real, y: real): var {
        for (let i = 0; i < rep.count; i++) {
            const it = rep.itemAt(i);
            if (!it) continue;
            if (x >= it.x && x <= it.x + it.width && y >= it.y && y <= it.y + it.height) return it.modelData;
        }
        return null;
    }
    function cellItem(id: int): Item {
        for (let i = 0; i < rep.count; i++) {
            const it = rep.itemAt(i);
            if (it && it.modelData.id === id) return it;
        }
        return null;
    }

    Grid {
        id: grid
        rows: root.vertical ? -1 : 1
        columns: root.vertical ? 1 : -1
        spacing: 2

        Repeater {
            id: rep
            // (keyed by window id: a title change or a resize updates a chip instead of rebuilding them all)
            model: ScriptModel { objectProp: "id"; values: root.wins }
            StyledRect {
                id: item
                required property var modelData
                readonly property var entry: Apps.lookup(modelData.app_id ?? "")
                readonly property string title: modelData.title || entry?.name || modelData.app_id || ""
                readonly property bool previews: Config.get("bar.taskbar.previews", true) === true
                implicitWidth: root.barS.iconSize + 10
                implicitHeight: root.barS.iconSize + 8
                radius: Theme.rounding.full
                opacity: root.dragWin && root.dragWin.id === modelData.id ? 0.45 : 1
                color: modelData.is_focused ? Qt.alpha(Theme.colors.m3primary, 0.22) : "transparent"
                border.width: modelData.is_urgent ? 2 : 0
                border.color: Theme.colors.m3error
                IconImage {
                    anchors.centerIn: parent
                    implicitSize: root.barS.iconSize + 2
                    source: Icons.path(item.entry?.icon ?? item.modelData.app_id ?? "", "application-x-executable")
                    opacity: item.modelData.is_focused ? 1 : 0.75
                }
                StateLayer {
                    id: layer
                    radius: item.radius
                    onActivated: m => {
                        if (m.button === Qt.RightButton) {
                            ShellState.barPreview = null;
                            ShellState.barPreviewIcon = false;
                            const p = item.mapToItem(null, item.width / 2, item.height / 2);
                            ShellState.showWinMenu(root.vertical ? p.y : p.x, root.screenName, item.modelData.id);
                        } else if (m.button === Qt.MiddleButton) {
                            Niri.action("close-window", "--id", String(item.modelData.id));
                        } else {
                            Niri.focusWindow(item.modelData.id);
                        }
                    }
                }
                BarInfo { target: item; icon: ""; text: item.title; hovered: layer.hovered && !item.previews && !root.dragWin }
                Timer {
                    id: previewDelay
                    interval: ShellState.barPreview ? 120 : 450
                    onTriggered: {
                        if (!layer.hovered || !item.previews || ShellState.openPanel !== "" || root.dragWin) return;
                        const sn = QsWindow.window?.screen?.name ?? "";
                        const p = item.mapToItem(null, item.width / 2, item.height / 2);
                        ShellState.hoverBarWindow(item.modelData.id, Theme.barVerticalFor(sn) ? p.y : p.x, sn);
                    }
                }
                Connections {
                    target: layer
                    function onHoveredChanged(): void {
                        if (layer.hovered) { previewDelay.restart(); return; }
                        previewDelay.stop();
                        if (ShellState.barPreview?.id === item.modelData.id) ShellState.barPreviewIcon = false;
                    }
                }
            }
        }
    }

    // Drag a tiled window chip onto another to reorder columns on this workspace
    DragHandler {
        target: null
        acceptedButtons: Qt.LeftButton
        onActiveChanged: {
            if (active) {
                const w = root.cellAt(centroid.pressPosition.x, centroid.pressPosition.y);
                root.dragWin = w && O.colIndex(w) > 0 ? w : null;
                root.dropWin = null;
                return;
            }
            const from = root.dragWin, to = root.dropWin;
            root.dragWin = null;
            root.dropWin = null;
            if (!from || !to || from.id === to.id) return;
            const cFrom = O.colIndex(from), cTo = O.colIndex(to);
            if (cFrom > 0 && cTo > 0 && cFrom !== cTo) {
                const a = O.moveColArgv(from.id, cTo);
                if (a) Quickshell.execDetached(a);
            }
        }
        onCentroidChanged: if (active && root.dragWin) root.dropWin = root.cellAt(centroid.position.x, centroid.position.y)
    }
    Rectangle {
        readonly property var cell: root.dropWin && root.dragWin && root.dropWin.id !== root.dragWin.id && O.colIndex(root.dropWin) > 0 ? root.cellItem(root.dropWin.id) : null
        visible: cell !== null
        readonly property bool after: cell !== null && O.colIndex(root.dropWin) > O.colIndex(root.dragWin)
        x: cell ? (root.vertical ? 2 : cell.x + (after ? cell.width - 1 : -2)) : 0
        y: cell ? (root.vertical ? cell.y + (after ? cell.height - 1 : -2) : 2) : 0
        width: root.vertical ? root.width - 4 : 3
        height: root.vertical ? 3 : root.height - 4
        radius: 2
        color: Theme.colors.m3primary
    }
}
