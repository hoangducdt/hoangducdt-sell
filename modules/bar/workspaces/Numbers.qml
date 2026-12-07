import QtQuick
import qs.theme
import qs.components

// Plain numbers with an underline (a side line on a vertical bar) that slides to the active one.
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

            x: root.ws.vertical ? 0 : root.ws.at(index)
            y: root.ws.vertical ? root.ws.at(index) : 0
            width: root.ws.slot
            height: root.ws.slot

            StyledText {
                anchors.centerIn: parent
                anchors.verticalCenterOffset: root.ws.vertical ? 0 : -1
                text: slot.modelData.name ?? slot.modelData.idx
                font.pixelSize: slot.active ? Math.round(root.ws.textPx * 1.2) : root.ws.textPx
                font.weight: slot.active ? Font.Bold : Font.Normal
                color: slot.modelData.is_urgent ? Theme.colors.m3error
                     : slot.active ? Theme.colors.m3primary
                     : root.ws.occupied(slot.modelData) ? Theme.colors.m3onSurface : Theme.colors.m3outline
            }
            StateLayer {
                radius: Theme.rounding.small
                onActivated: root.ws.activate(slot.modelData)
            }
        }
    }

    StyledRect {
        visible: root.ws.activeIndex >= 0
        property real along: root.ws.at(Math.max(0, root.ws.activeIndex)) + root.ws.slot * 0.25
        x: root.ws.vertical ? 0 : along
        y: root.ws.vertical ? along : root.height - height
        width: root.ws.vertical ? 3 : root.ws.slot * 0.5
        height: root.ws.vertical ? root.ws.slot * 0.5 : 3
        radius: 2
        color: Theme.colors.m3primary

        Behavior on along { Anim { kind: "spatial" } }
    }
}
