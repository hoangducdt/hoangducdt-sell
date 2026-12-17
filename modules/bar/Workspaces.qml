import QtQuick
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "workspaces"
import "../../lib/wsops.js" as O
import "../../lib/wsapps.js" as WA

// Workspace indicator. Look is chosen by bar.workspaces.face:
// pills | sliding | numbers | dots | pacman | morph | trace | columns (5.60: the scrolling columns) | apps (6.60: app icons)
Item {
    id: root

    required property string screenName
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    property string faceOverride: ""       // Settings previews render a specific face
    readonly property string face: faceOverride || Config.forScreen("bar", root.screenName, "workspaces.face", "pills")
    readonly property bool showEmpty: Config.forScreen("bar", root.screenName, "workspaces.showEmpty", true)
    // vertical bar: faces run top → bottom (Settings previews force horizontal)
    property bool vertical: Theme.barVerticalFor(root.screenName)
    // one workspace cell: as tall as the bar's chips (a smaller cell squeezed the numbers out of
    // their dots — 28 px bar − 2×10 padding left 8 px)
    readonly property int slot: Math.max(14, root.barS.height - Theme.padding.normal)
    readonly property real gap: Theme.spacing.small
    readonly property real step: slot + gap
    // text inside a cell, scaled with it
    readonly property int textPx: Math.max(9, Math.round(slot * 0.58))
    // position of cell i along the bar (x on a horizontal bar, y on a vertical one)
    function at(i: int): real { return i * step; }
    readonly property real length: Math.max(0, list.length * step - gap)

    // Shared data for every face. ScriptModel keyed by id keeps delegates alive across niri events.
    readonly property int maxCount: Config.forScreen("bar", root.screenName, "workspaces.count", 0)
    readonly property var list: Niri.workspacesFor(screenName).filter(w => showEmpty || w.is_active || Niri.windowsOn(w.id).length > 0)
        .filter((w, i) => maxCount <= 0 || i < maxCount || w.is_active)
    readonly property int activeIndex: list.findIndex(w => w.is_active)
    readonly property ScriptModel model: ScriptModel {
        objectProp: "id"
        values: root.list
    }

    function occupied(ws: var): bool {
        return Niri.windowsOn(ws.id).length > 0;
    }
    function activate(ws: var): void {
        Niri.focusWorkspace(ws);
    }

    implicitWidth: vertical ? slot : loader.implicitWidth
    implicitHeight: vertical ? loader.implicitHeight : slot

    Loader {
        id: loader

        anchors.centerIn: parent
        sourceComponent: ({ pills: pillsC, sliding: slidingC, numbers: numbersC, dots: dotsC, pacman: pacmanC, morph: morphC, trace: traceC, columns: columnsC, apps: appsC })[root.face] ?? pillsC
    }

    // 6.92 (bar.workspaces.windowCount): each workspace's window count, a small badge at the corner of
    // its cell — faces with one cell per slot (ws.at); the apps / columns faces show the windows already
    readonly property bool windowCount: Config.forScreen("bar", root.screenName, "workspaces.windowCount", false)
    Repeater {
        model: root.windowCount && root.face !== "apps" && root.face !== "columns" ? root.model : null
        StyledRect {
            id: badge
            required property var modelData
            required property int index
            readonly property string label: WA.countBadge(Niri.windowsOn(modelData.id).length, root.face, root.windowCount)
            visible: label !== ""
            z: 2
            // the face's own cell (pills / dots: the active one is wider) — found again when the cells change
            property var cell: null
            // (root?.: a call made later than this badge, which may be gone by then)
            function find(): void { const c = root?.cellItem(badge?.modelData?.id ?? -1) ?? null; if (badge) badge.cell = c; }
            Component.onCompleted: Qt.callLater(find)
            Connections {
                target: root
                function onListChanged() { Qt.callLater(badge.find); }
            }
            Connections {
                target: loader
                function onItemChanged() { Qt.callLater(badge.find); }
            }
            // (x / y / width of the cell and the face read here: the binding follows them as they move)
            readonly property point corner: {
                const c = badge.cell;
                if (!c || !c.parent) return Qt.point(-100, -100);
                void [c.x, c.y, c.width, c.height, loader.x, loader.y, loader.item?.x ?? 0, loader.item?.y ?? 0, c.parent.x, c.parent.y];
                return c.mapToItem(root, c.width, 0);
            }
            x: corner.x - width * 0.75
            y: corner.y - height * 0.25
            width: Math.max(height, num.implicitWidth + 4)
            height: Math.max(9, Math.round(root.slot * 0.45))
            radius: height / 2
            color: index === root.activeIndex ? Theme.colors.m3primary : Theme.colors.m3secondaryContainer
            StyledText {
                id: num
                anchors.centerIn: parent
                text: badge.label
                font.pixelSize: Math.max(7, Math.round(badge.height * 0.72))
                font.weight: Font.Bold
                color: badge.index === root.activeIndex ? Theme.colors.m3onPrimary : Theme.colors.m3onSecondaryContainer
            }
        }
    }

    Component { id: pillsC; Pills { ws: root } }
    Component { id: slidingC; Sliding { ws: root } }
    Component { id: numbersC; Numbers { ws: root } }
    Component { id: dotsC; Dots { ws: root } }
    Component { id: pacmanC; Pacman { ws: root } }
    Component { id: morphC; Morph { ws: root } }
    Component { id: traceC; Trace { ws: root } }
    Component { id: columnsC; Columns { ws: root } }
    Component { id: appsC; AppIcons { ws: root } }   // 6.60

    // the workspace cell under a point of this item (any face: down the item tree to a cell's modelData)
    function cellAt(px: real, py: real): var {
        let it = loader.item, x = px, y = py, found = null;
        for (let depth = 0; it && depth < 8; depth++) {
            const local = root.mapToItem(it, x, y);
            const c = it.childAt(local.x, local.y);
            if (!c) break;
            if (c.modelData && c.modelData.id !== undefined && c.modelData.idx !== undefined) found = c.modelData;
            it = c;
        }
        return found;
    }

    // 6.58 / 6.60.1: a right click opens the menu of the workspace under it (WsRename: rename, close, kill)
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.RightButton
        enabled: root.faceOverride === ""
        onClicked: mouse => {
            const ws = root.cellAt(mouse.x, mouse.y);
            const p = root.mapToItem(null, mouse.x, mouse.y);
            if (ShellState.openPanel === "wsrename") ShellState.close();
            else ShellState.showWsRename(root.vertical ? p.y : p.x, root.screenName, ws ? ws.id : -1);
        }
    }

    // 6.60.1: drag a workspace onto another place (a click stays a click: the drag starts past the threshold)
    property var dragWs: null
    property var dropWs: null
    DragHandler {
        id: drag
        target: null
        enabled: root.faceOverride === ""
        acceptedButtons: Qt.LeftButton
        onActiveChanged: {
            if (active) {
                root.dragWs = root.cellAt(centroid.pressPosition.x, centroid.pressPosition.y);
                return;
            }
            const from = root.dragWs, to = root.dropWs;
            root.dragWs = null;
            root.dropWs = null;
            if (from && to && from.id !== to.id) {
                const a = O.moveArgv(from.output, from.idx, to.idx);
                if (a) Quickshell.execDetached(a);
            }
        }
        onCentroidChanged: if (active && root.dragWs) root.dropWs = root.cellAt(centroid.position.x, centroid.position.y)
    }
    // where it will land: a ring around the target cell
    Rectangle {
        readonly property var cell: root.dropWs && root.dragWs && root.dropWs.id !== root.dragWs.id ? root.cellItem(root.dropWs.id) : null
        visible: cell !== null
        readonly property point at: cell ? cell.mapToItem(root, 0, 0) : Qt.point(0, 0)
        x: at.x - 2; y: at.y - 2
        width: (cell?.width ?? 0) + 4; height: (cell?.height ?? 0) + 4
        radius: Theme.rounding.full
        color: "transparent"
        border.width: 2
        border.color: Theme.colors.m3tertiary
        z: 5
    }
    function cellItem(id: int): var {
        const walk = it => {
            for (const c of it.children) {
                if (c.modelData && c.modelData.id === id && c.modelData.idx !== undefined) return c;
                const r = walk(c);
                if (r) return r;
            }
            return null;
        };
        return loader.item ? walk(loader.item) : null;
    }

    WheelStepper {
        onStep: d => Niri.focusWorkspaceRelative(root.screenName, d > 0 ? "up" : "down")
    }
}
