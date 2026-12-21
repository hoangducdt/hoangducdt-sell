import QtQuick
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "workspaces"
import "../../lib/wsops.js" as O
import "../../lib/wsapps.js" as WA

Item {
    id: root

    required property string screenName
    readonly property var barS: Theme.barFor(root.screenName)
    property string faceOverride: ""
    readonly property string face: faceOverride || Config.forScreen("bar", root.screenName, "workspaces.face", "pills")
    readonly property bool showEmpty: Config.forScreen("bar", root.screenName, "workspaces.showEmpty", true)
    property bool vertical: Theme.barVerticalFor(root.screenName)
    readonly property int slot: Math.max(14, root.barS.height - Theme.padding.normal)
    readonly property real gap: Theme.spacing.small
    readonly property real step: slot + gap
    readonly property int textPx: Math.max(9, Math.round(slot * 0.58))
    function at(i: int): real { return i * step; }
    readonly property real length: Math.max(0, list.length * step - gap)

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
            property var cell: null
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
    Component { id: appsC; AppIcons { ws: root } }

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
