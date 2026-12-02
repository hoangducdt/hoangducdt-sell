import QtQuick
import qs.theme
import qs.components

// A track through all slots; the filled trace and a glowing head run to the active one.
Item {
    id: root

    required property var ws
    readonly property bool v: ws.vertical
    readonly property real half: ws.slot / 2
    readonly property real head: ws.at(Math.max(0, ws.activeIndex)) + half    // head centre along the bar

    implicitWidth: v ? ws.slot : ws.length
    implicitHeight: v ? ws.length : ws.slot

    // track
    Rectangle {
        x: root.v ? root.half - 1 : root.half
        y: root.v ? root.half : root.half - 1
        width: root.v ? 2 : Math.max(0, root.ws.length - root.ws.slot)
        height: root.v ? Math.max(0, root.ws.length - root.ws.slot) : 2
        radius: 1
        color: Theme.colors.m3outlineVariant
    }
    // filled trace up to the head
    Rectangle {
        property real len: Math.max(0, root.head - root.half)
        x: root.v ? root.half - 1.5 : root.half
        y: root.v ? root.half : root.half - 1.5
        width: root.v ? 3 : len
        height: root.v ? len : 3
        radius: 2
        color: Theme.colors.m3primary
        Behavior on len { Anim { kind: "spatial" } }
    }

    Repeater {
        model: root.ws.model
        Item {
            id: slot
            required property var modelData
            required property int index
            x: root.v ? 0 : root.ws.at(index)
            y: root.v ? root.ws.at(index) : 0
            width: root.ws.slot
            height: root.ws.slot
            Rectangle {
                anchors.centerIn: parent
                width: Math.round(root.ws.slot * (root.ws.occupied(slot.modelData) ? 0.36 : 0.26))
                height: width
                radius: width / 2
                color: slot.modelData.is_urgent ? Theme.colors.m3error
                     : slot.index <= root.ws.activeIndex ? Theme.colors.m3primary : Theme.colors.m3outline
            }
            StateLayer { radius: Theme.rounding.full; onActivated: root.ws.activate(slot.modelData) }
        }
    }

    // head: glow ring outside, number inside — fits the cell
    Rectangle {
        id: headDot
        visible: root.ws.activeIndex >= 0
        property real along: root.head
        Behavior on along { Anim { kind: "spatial" } }
        width: root.ws.slot
        height: width
        x: root.v ? 0 : along - width / 2
        y: root.v ? along - height / 2 : 0
        radius: width / 2
        color: Qt.alpha(Theme.colors.m3primary, 0.3)
        Rectangle {
            anchors.centerIn: parent
            width: parent.width - 6
            height: width
            radius: width / 2
            color: Theme.colors.m3primary
            StyledText {
                anchors.centerIn: parent
                text: root.ws.list[root.ws.activeIndex]?.name ?? root.ws.list[root.ws.activeIndex]?.idx ?? ""
                font.pixelSize: Math.max(8, Math.round(root.ws.slot * 0.42))
                font.weight: Font.Bold
                color: Theme.colors.m3onPrimary
            }
        }
    }
}
