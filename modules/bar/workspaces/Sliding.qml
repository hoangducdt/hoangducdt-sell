import QtQuick
import qs.theme
import qs.components

// One highlight that slides (with expressive overshoot) between numbered slots.
Item {
    id: root

    required property var ws

    implicitWidth: ws.vertical ? ws.slot : ws.length
    implicitHeight: ws.vertical ? ws.length : ws.slot

    StyledRect {
        visible: root.ws.activeIndex >= 0
        property real along: root.ws.at(Math.max(0, root.ws.activeIndex))
        x: root.ws.vertical ? 0 : along
        y: root.ws.vertical ? along : 0
        width: root.ws.slot
        height: root.ws.slot
        radius: Theme.rounding.full
        color: Theme.colors.m3primary

        Behavior on along { Anim { kind: "spatial" } }
    }

    Repeater {
        model: root.ws.model

        Item {
            id: slot

            required property var modelData
            required property int index
            readonly property bool active: index === root.ws.activeIndex

            x: root.ws.vertical ? 0 : root.ws.at(index)
            y: root.ws.vertical ? root.ws.at(index) : 0
            width: root.ws.slot
            height: root.ws.slot

            StyledText {
                anchors.centerIn: parent
                text: slot.modelData.name ?? slot.modelData.idx
                font.pixelSize: root.ws.textPx
                font.weight: slot.active ? Font.Bold : Font.Normal
                color: slot.modelData.is_urgent ? Theme.colors.m3error
                     : slot.active ? Theme.colors.m3onPrimary
                     : root.ws.occupied(slot.modelData) ? Theme.colors.m3onSurface : Theme.colors.m3outline
                Behavior on color { enabled: Theme.animScale > 0; ColorAnimation { duration: Math.round(150 * Theme.animScale) } }
            }
            StateLayer {
                radius: Theme.rounding.full
                onActivated: root.ws.activate(slot.modelData)
            }
        }
    }
}
