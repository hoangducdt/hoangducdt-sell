import QtQuick
import qs.theme
import qs.components

// Minimal dots: filled = has windows, ring = empty, big = active.
Item {
    id: root

    required property var ws
    readonly property real cell: ws.slot * 0.75
    readonly property real step: cell + ws.gap * 0.5
    readonly property real length: Math.max(0, ws.list.length * step - ws.gap * 0.5)

    implicitWidth: ws.vertical ? ws.slot : length
    implicitHeight: ws.vertical ? length : ws.slot

    Repeater {
        model: root.ws.model

        Item {
            id: slot

            required property var modelData
            required property int index
            readonly property bool active: index === root.ws.activeIndex
            readonly property bool occupied: root.ws.occupied(modelData)

            x: root.ws.vertical ? 0 : index * root.step
            y: root.ws.vertical ? index * root.step : 0
            width: root.ws.vertical ? root.ws.slot : root.cell
            height: root.ws.vertical ? root.cell : root.ws.slot

            StyledRect {
                anchors.centerIn: parent
                property real d: slot.active ? root.cell * 0.85 : root.cell * 0.42
                width: d
                height: d
                radius: d / 2
                color: slot.modelData.is_urgent ? Theme.colors.m3error
                     : slot.active ? Theme.colors.m3primary
                     : slot.occupied ? Theme.colors.m3onSurfaceVariant : "transparent"
                border.width: !slot.active && !slot.occupied ? 1.5 : 0
                border.color: Theme.colors.m3outline

                Behavior on d {
                    Anim { kind: "fastSpatial" }
                }
            }
            StateLayer {
                radius: Theme.rounding.full
                onActivated: root.ws.activate(slot.modelData)
            }
        }
    }
}
