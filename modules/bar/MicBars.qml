import QtQuick
import qs.theme
import qs.services

Row {
    id: root
    property color color: "white"
    height: 12
    spacing: 2
    Component.onCompleted: MicLevel.users++
    Component.onDestruction: MicLevel.users--
    Repeater {
        model: 5
        Rectangle {
            required property int index
            anchors.verticalCenter: parent.verticalCenter
            width: 2
            height: 2 + 10 * (MicLevel.history[index] ?? 0)
            radius: 1
            color: root.color
            Behavior on height { NumberAnimation { duration: Theme.duration("expressiveFastEffects") } }
        }
    }
}
