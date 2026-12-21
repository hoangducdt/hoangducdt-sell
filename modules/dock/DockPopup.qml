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

PanelWindow {
    id: win

    readonly property bool open: ShellState.openPanel === "dockpopup" && !!ShellState.dockItem
    readonly property var item: ShellState.dockItem
    readonly property bool isFolder: item?.kind === "folder"
    readonly property string pinScreen: Config.screenHas("dock", ShellState.panelScreen, "pinned") ? ShellState.panelScreen : ""
    readonly property string folderScreen: Config.screenHas("dock", ShellState.panelScreen, "folders") ? ShellState.panelScreen : ""
    readonly property var folders: Config.forScreen("dock", folderScreen, "folders", {})
    readonly property var order: isFolder ? (folders[item.name] ?? []) : []
    readonly property var apps: {
        const l = (item?.items ?? []).slice();
        if (isFolder) l.sort((a, b) => order.indexOf(a.appId) - order.indexOf(b.appId));
        return l;
    }
    property int dragFrom: -1
    property int dropAt: -1
    property int outSlot: -1
    onOutSlotChanged: ShellState.dockOutSlot = outSlot >= 0 ? { screen: ShellState.panelScreen, slot: outSlot } : null
    function moveTo(appId: string, to: int): void {
        Config.setForScreen("dock", folderScreen, "folders", D.moveInFolder(folders, item.name, appId, to));
    }
    function moveOut(appId: string, slot: int): void {
        const r = D.outOfFolder(Config.forScreen("dock", pinScreen, "pinned", []), folders, appId,
                                ShellState.dockSpans[ShellState.panelScreen]?.ids ?? [], slot);
        Config.setForScreen("dock", pinScreen, "pinned", r.pinned);
        Config.setForScreen("dock", folderScreen, "folders", r.folders);
        close();
    }
    property bool renaming: false
    property string renameError: ""
    onOpenChanged: {
        renaming = false; renameError = "";
        if (open && ShellState.dockPopupRename) { ShellState.dockPopupRename = false; Qt.callLater(startRename); }
    }
    function startRename(): void {
        nameField.text = item?.name ?? ""; renaming = true;
        nameField.forceActiveFocus(); nameField.selectAll();
    }
    function rename(to: string): void {
        const r = D.renameFolder(Config.forScreen("dock", pinScreen, "pinned", []), folders, item.name, to);
        if (!r.ok) { renameError = I18n.tr("Tên trống hoặc đã có thư mục tên này"); return; }
        Config.setForScreen("dock", pinScreen, "pinned", r.pinned);
        Config.setForScreen("dock", folderScreen, "folders", r.folders);
        const n = D.folderName(to);
        ShellState.dockItem = Object.assign({}, item, { name: n, appId: "folder:" + n });
        renaming = false; renameError = "";
    }
    Timer {
        interval: 450
        running: win.open && ShellState.dockPopupHover && !cardHover.hovered && !ShellState.dockFolderHover && !win.renaming && win.dragFrom < 0
        onTriggered: win.close()
    }
    readonly property int columns: Math.max(1, Math.min(5, apps.length))
    readonly property int tileW: 88

    function close(): void { ShellState.close(); }

    ScreenLatch { id: latch; follow: ShellState.panelScreen }
    visible: latch.ready && (open || card.shown)
    screen: latch.screen
    color: "transparent"
    WlrLayershell.namespace: "sell-dockpopup"
    WlrLayershell.layer: WlrLayer.Top
    WlrLayershell.keyboardFocus: !open ? WlrKeyboardFocus.None : renaming ? WlrKeyboardFocus.Exclusive
        : cardHover.hovered ? WlrKeyboardFocus.OnDemand : WlrKeyboardFocus.None
    exclusionMode: ExclusionMode.Ignore
    BackgroundEffect.blurRegion: card.shown && Theme.transparency.enabled ? (merge.active ? merge.blur : card.blurShape) : null
    anchors { top: true; bottom: true; left: true; right: true }

    MouseArea { anchors.fill: parent; onClicked: win.close() }
    Shortcut { sequence: "Escape"; enabled: win.open; onActivated: win.close() }

    DockMerge { id: merge; panelCard: card }

    EdgePanel {
        id: card
        drawShape: !merge.active
        clip: win.dragFrom < 0
        edges: [Theme.dockEdgeFor(ShellState.panelScreen)]
        align: "at"
        at: ShellState.dockX
        lift: Math.max(0, (ShellState.dockSpans[ShellState.panelScreen]?.reach ?? 0) - (insets[from] ?? 0))
        open: win.open
        padding: Theme.padding.normal
        panelWidth: win.columns * (win.tileW + grid.columnSpacing) - grid.columnSpacing + Theme.padding.normal * 2
        panelHeight: Math.min(height, col.implicitHeight + Theme.padding.normal * 2)
        HoverHandler { id: cardHover }

        ColumnLayout {
            id: col
            anchors.left: parent.left
            anchors.right: parent.right
            spacing: Theme.spacing.small

            RowLayout {
                Layout.fillWidth: true
                Layout.margins: Theme.padding.small
                StyledText {
                    visible: !win.renaming
                    Layout.fillWidth: true
                    text: win.item?.name ?? I18n.tr("Ứng dụng khác")
                    font.weight: Font.Bold
                    elide: Text.ElideRight
                }
                StyledRect {
                    visible: win.renaming
                    Layout.fillWidth: true
                    implicitHeight: nameField.implicitHeight + 10
                    radius: Theme.rounding.small
                    color: Qt.alpha(Theme.colors.m3onSurface, 0.08)
                    TextInput {
                        id: nameField
                        anchors.fill: parent; anchors.margins: 5
                        color: Theme.colors.m3onSurface
                        font.family: Theme.fontFamily; font.weight: Font.Bold; font.pixelSize: Theme.fontSize.normal
                        selectByMouse: true
                        maximumLength: 32
                        Keys.onReturnPressed: win.rename(text)
                        Keys.onEnterPressed: win.rename(text)
                        Keys.onEscapePressed: e => { win.renaming = false; win.renameError = ""; e.accepted = true; }
                    }
                }
                IconButton {
                    visible: win.isFolder
                    icon: win.renaming ? "check" : "edit"
                    tooltip: win.renaming ? I18n.tr("Lưu") : I18n.tr("Đổi tên thư mục")
                    onClicked: {
                        ShellState.dockPopupHover = false;
                        if (win.renaming) { win.rename(nameField.text); return; }
                        win.startRename();
                    }
                }
            }
            StyledText { visible: win.renameError !== ""; Layout.leftMargin: Theme.padding.small; text: win.renameError; size: "small"; color: Theme.colors.m3error }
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
                        required property int index
                        property point dragOff: Qt.point(0, 0)
                        readonly property int showAt: {
                            const f = win.dragFrom, t = win.dropAt;
                            if (f < 0 || t < 0 || index === f) return index;
                            if (t > f && index > f && index <= t) return index - 1;
                            if (t < f && index < f && index >= t) return index + 1;
                            return index;
                        }
                        readonly property real shiftX: (showAt % win.columns - index % win.columns) * (win.tileW + grid.columnSpacing)
                        readonly property real shiftY: (Math.floor(showAt / win.columns) - Math.floor(index / win.columns)) * (84 + grid.rowSpacing)
                        transform: Translate {
                            x: win.dragFrom === tile.index ? tile.dragOff.x : tile.shiftX
                            y: win.dragFrom === tile.index ? tile.dragOff.y : tile.shiftY
                            Behavior on x { enabled: win.dragFrom >= 0 && win.dragFrom !== tile.index && Theme.animScale > 0; NumberAnimation { duration: Math.round(140 * Theme.animScale); easing.type: Easing.OutCubic } }
                            Behavior on y { enabled: win.dragFrom >= 0 && win.dragFrom !== tile.index && Theme.animScale > 0; NumberAnimation { duration: Math.round(140 * Theme.animScale); easing.type: Easing.OutCubic } }
                        }
                        scale: win.dragFrom === index ? 1.08 : 1
                        opacity: win.dragFrom === index ? 0.9 : 1
                        z: win.dragFrom === index ? 2 : 0
                        readonly property bool isFolder: modelData.kind === "folder"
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
                            cursorShape: win.dragFrom === tile.index ? Qt.ClosedHandCursor : Qt.PointingHandCursor
                            preventStealing: win.dragFrom >= 0
                            property point pressAt
                            property bool dragged: false
                            onPressed: m => { pressAt = mapToItem(grid, m.x, m.y); dragged = false; }
                            onPositionChanged: m => {
                                if (!pressed || !win.isFolder || tile.isFolder || m.buttons !== Qt.LeftButton) return;
                                const p = mapToItem(grid, m.x, m.y), dx = p.x - pressAt.x, dy = p.y - pressAt.y;
                                if (!dragged && Math.hypot(dx, dy) > 8) { dragged = true; win.dragFrom = tile.index; ShellState.dockPopupHover = false; }
                                if (!dragged) return;
                                tile.dragOff = Qt.point(dx, dy);
                                const g = grid.mapToItem(null, p.x, p.y);
                                win.outSlot = D.dockSlotAt(ShellState.dockSpans[ShellState.panelScreen] ?? null, g.x, g.y, win.width, win.height);
                                if (win.outSlot >= 0) { win.dropAt = -1; return; }
                                const c = Math.max(0, Math.min(win.columns - 1, Math.floor(p.x / (win.tileW + grid.columnSpacing))));
                                const r = Math.max(0, Math.floor(p.y / (84 + grid.rowSpacing)));
                                win.dropAt = Math.min(win.apps.length - 1, r * win.columns + c);
                            }
                            onReleased: {
                                if (!dragged) return;
                                const to = win.dropAt, out = win.outSlot;
                                tile.dragOff = Qt.point(0, 0);
                                win.dragFrom = -1; win.dropAt = -1; win.outSlot = -1;
                                if (out >= 0) win.moveOut(tile.modelData.appId, out);
                                else if (to >= 0 && to !== tile.index) win.moveTo(tile.modelData.appId, to);
                                Qt.callLater(() => { dragged = false; });
                            }
                            onCanceled: { tile.dragOff = Qt.point(0, 0); win.dragFrom = -1; win.dropAt = -1; win.outSlot = -1; dragged = false; }
                            onClicked: m => {
                                if (dragged) return;
                                if (tile.isFolder) { ShellState.showDockPopup(tile.modelData, ShellState.dockX, ShellState.panelScreen); return; }
                                if (m.button === Qt.RightButton) {
                                    ShellState.showDockMenu(tile.modelData, ShellState.dockX, ShellState.panelScreen);
                                    return;
                                }
                                win.close();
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
