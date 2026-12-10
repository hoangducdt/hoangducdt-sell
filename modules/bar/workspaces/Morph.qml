import QtQuick
import qs.theme
import qs.components

// Slots are small circles; the active one morphs into a rotated rounded square (sized so its
// diagonal still fits the cell) with the workspace number upright inside.
Item {
    id: root

    required property var ws

    implicitWidth: ws.vertical ? ws.slot : ws.length
    implicitHeight: ws.vertical ? ws.length : ws.slot

    Repeater {
        model: root.ws.model

        Item {
            id: slot
            required property var modelData
            required property int index
            readonly property bool active: index === root.ws.activeIndex
            readonly property bool occupied: root.ws.occupied(modelData)

            x: root.ws.vertical ? 0 : root.ws.at(index)
            y: root.ws.vertical ? root.ws.at(index) : 0
            width: root.ws.slot
            height: root.ws.slot

            StyledRect {
                anchors.centerIn: parent
                // 0.68 × √2 ≈ 0.96: the turned square's corners stay inside the cell
                property real size: slot.active ? root.ws.slot * 0.68 : (slot.occupied ? root.ws.slot * 0.42 : root.ws.slot * 0.28)
                width: size
                height: size
                radius: slot.active ? size * 0.25 : size / 2
                rotation: slot.active ? 45 : 0
                antialiasing: true
                color: slot.modelData.is_urgent ? Theme.colors.m3error
                     : slot.active ? Theme.colors.m3primary
                     : slot.occupied ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3outlineVariant

                Behavior on size { Anim { kind: "fastSpatial" } }
                Behavior on radius { Anim { kind: "fastSpatial" } }
                Behavior on rotation { Anim { kind: "spatial" } }
            }
            StyledText {
                anchors.centerIn: parent
                visible: slot.active
                text: slot.modelData.name ?? slot.modelData.idx
                font.pixelSize: Math.max(8, Math.round(root.ws.slot * 0.42))
                font.weight: Font.Bold
                color: Theme.colors.m3onPrimary
            }
            StateLayer { radius: Theme.rounding.full; onActivated: root.ws.activate(slot.modelData) }
        }
    }
}
