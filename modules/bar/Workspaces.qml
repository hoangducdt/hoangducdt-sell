import QtQuick
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "workspaces"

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

    Component { id: pillsC; Pills { ws: root } }
    Component { id: slidingC; Sliding { ws: root } }
    Component { id: numbersC; Numbers { ws: root } }
    Component { id: dotsC; Dots { ws: root } }
    Component { id: pacmanC; Pacman { ws: root } }
    Component { id: morphC; Morph { ws: root } }
    Component { id: traceC; Trace { ws: root } }
    Component { id: columnsC; Columns { ws: root } }
    Component { id: appsC; AppIcons { ws: root } }   // 6.60

    // 6.58: a right click renames the screen's active workspace (WsRename)
    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.RightButton
        enabled: root.faceOverride === ""
        onClicked: {
            const p = root.mapToItem(null, root.width / 2, root.height / 2);
            if (ShellState.openPanel === "wsrename") ShellState.close();
            else ShellState.showWsRename(root.vertical ? p.y : p.x, root.screenName);
        }
    }
    WheelStepper {
        onStep: d => Niri.focusWorkspaceRelative(root.screenName, d > 0 ? "up" : "down")
    }
}
