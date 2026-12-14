import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../../lib/niri.js" as N

// Columns (5.60): the active workspace opens into a map of its scrolling-layout columns — each as
// wide as the real one (niri's event stream: Window.layout, lib/niri.js columnsOf / columnSpans), the
// focused column lit; click a column to focus it, scroll to move one column. Other workspaces are small numbered pills.
// While some columns are off screen, an outline marks the ones the screen shows (5.90, lib/niri.js viewOf).
Item {
    id: root

    required property var ws
    readonly property var activeWs: ws.activeIndex >= 0 ? ws.list[ws.activeIndex] : null
    readonly property var cols: activeWs ? Niri.columnsOf(activeWs.id) : []
    readonly property var view: {
        const scr = Quickshell.screens.find(s => s.name === ws.screenName);
        const ins = Theme.insetsFor(ws.screenName);
        return scr && cols.length > 0 ? Niri.viewOn(ws.screenName, scr.width - ins.left - ins.right) : null;
    }
    // the active cell grows with its columns, within limits
    readonly property real longSide: Math.max(ws.slot * 1.8, Math.min(ws.slot * 6, cols.length * ws.slot * 0.9 + ws.slot * 0.6))

    implicitWidth: ws.vertical ? ws.slot : ws.length + (ws.activeIndex >= 0 ? longSide - ws.slot : 0)
    implicitHeight: ws.vertical ? ws.length + (ws.activeIndex >= 0 ? longSide - ws.slot : 0) : ws.slot

    Repeater {
        model: root.ws.model

        StyledRect {
            id: item

            required property var modelData
            required property int index
            readonly property bool active: modelData.is_active
            readonly property bool mapped: active && root.cols.length > 0
            readonly property bool occupied: root.ws.occupied(modelData)
            property real along: root.ws.at(index) + (root.ws.activeIndex >= 0 && index > root.ws.activeIndex ? root.longSide - root.ws.slot : 0)
            property real size: active ? root.longSide : root.ws.slot

            x: root.ws.vertical ? 0 : along
            y: root.ws.vertical ? along : 0
            width: root.ws.vertical ? root.ws.slot : size
            height: root.ws.vertical ? size : root.ws.slot
            radius: Theme.rounding.full
            color: modelData.is_urgent ? Theme.colors.m3error
                 : item.mapped ? Theme.colors.m3surfaceContainerHighest
                 : active ? Theme.colors.m3primary
                 : occupied ? Theme.colors.m3surfaceContainerHighest
                 : "transparent"
            border.width: !active && !occupied ? 1 : 0
            border.color: Theme.colors.m3outlineVariant

            Behavior on size { Anim { kind: "fastSpatial" } }
            Behavior on along { Anim { kind: "fastSpatial" } }

            StyledText {
                anchors.centerIn: parent
                visible: !item.mapped
                text: item.modelData.name ?? item.modelData.idx
                font.pixelSize: root.ws.textPx
                font.weight: item.active ? Font.Bold : Font.Normal
                color: item.modelData.is_urgent ? Theme.colors.m3onError
                     : item.active ? Theme.colors.m3onPrimary : Theme.colors.m3onSurfaceVariant
            }

            StateLayer {
                visible: !item.mapped
                onActivated: root.ws.activate(item.modelData)
            }

            Item {
                id: map
                visible: item.mapped
                anchors.fill: parent
                anchors.margins: Math.max(2, Math.round(root.ws.slot * 0.2))
                readonly property var spans: N.columnSpans(root.cols, root.ws.vertical ? height : width, 4, 2)

                // scroll moves the focus one column (niri's own actions, no polling)
                WheelHandler {
                    acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
                    onWheel: ev => {
                        const d = ev.angleDelta.y !== 0 ? ev.angleDelta.y : ev.angleDelta.x;
                        if (d !== 0) Niri.action(d < 0 ? "focus-column-right" : "focus-column-left");
                    }
                }

                // the shown stretch, only while something is hidden (same column order as cols)
                StyledRect {
                    readonly property var v: root.view
                    readonly property bool on: item.mapped && v !== null && v.first >= 0 && (v.left.count + v.right.count) > 0
                        && map.spans.length === root.cols.length
                    readonly property var a: on ? map.spans[v.first] : null
                    readonly property var b: on ? map.spans[v.last] : null
                    readonly property real start: a ? a.start - 2 : 0
                    readonly property real size: a && b ? b.start + b.size - a.start + 4 : 0
                    visible: on
                    x: root.ws.vertical ? -2 : start
                    y: root.ws.vertical ? start : -2
                    width: root.ws.vertical ? map.width + 4 : size
                    height: root.ws.vertical ? size : map.height + 4
                    radius: Theme.rounding.full
                    color: "transparent"
                    border.width: 1.5
                    border.color: Theme.colors.m3primary
                }

                Repeater {
                    model: item.mapped ? root.cols.length : 0

                    StyledRect {
                        id: seg
                        required property int index
                        readonly property var col: root.cols[index]
                        readonly property var span: map.spans[index] ?? { start: 0, size: 0 }

                        x: root.ws.vertical ? 0 : span.start
                        y: root.ws.vertical ? span.start : 0
                        width: root.ws.vertical ? map.width : span.size
                        height: root.ws.vertical ? span.size : map.height
                        radius: Theme.rounding.full
                        color: col.focused ? Theme.colors.m3primary : Theme.colors.m3outline

                        StateLayer {
                            onActivated: Niri.focusWindow(seg.col.windowId)
                        }
                    }
                }
            }
        }
    }
}
