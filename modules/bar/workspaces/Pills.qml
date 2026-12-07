import QtQuick
import qs.theme
import qs.components

// Active workspace is an elongated filled pill.
Item {
    id: root

    required property var ws
    readonly property real longSide: ws.slot * 1.8

    // the active cell is longer: everything after it moves along by the difference
    implicitWidth: ws.vertical ? ws.slot : ws.length + (ws.activeIndex >= 0 ? longSide - ws.slot : 0)
    implicitHeight: ws.vertical ? ws.length + (ws.activeIndex >= 0 ? longSide - ws.slot : 0) : ws.slot

    Repeater {
        model: root.ws.model

        StyledRect {
            id: item

            required property var modelData
            required property int index
            readonly property bool active: modelData.is_active
            readonly property bool occupied: root.ws.occupied(modelData)
            property real along: root.ws.at(index) + (root.ws.activeIndex >= 0 && index > root.ws.activeIndex ? root.longSide - root.ws.slot : 0)
            property real size: active ? root.longSide : root.ws.slot

            x: root.ws.vertical ? 0 : along
            y: root.ws.vertical ? along : 0
            width: root.ws.vertical ? root.ws.slot : size
            height: root.ws.vertical ? size : root.ws.slot
            radius: Theme.rounding.full
            color: modelData.is_urgent ? Theme.colors.m3error
                 : active ? Theme.colors.m3primary
                 : occupied ? Theme.colors.m3surfaceContainerHighest
                 : "transparent"
            border.width: !active && !occupied ? 1 : 0
            border.color: Theme.colors.m3outlineVariant

            Behavior on size { Anim { kind: "fastSpatial" } }
            Behavior on along { Anim { kind: "fastSpatial" } }

            StyledText {
                anchors.centerIn: parent
                text: item.modelData.name ?? item.modelData.idx
                font.pixelSize: root.ws.textPx
                font.weight: item.active ? Font.Bold : Font.Normal
                color: item.modelData.is_urgent ? Theme.colors.m3onError
                     : item.active ? Theme.colors.m3onPrimary : Theme.colors.m3onSurfaceVariant
            }

            StateLayer {
                onActivated: root.ws.activate(item.modelData)
            }
        }
    }
}
