import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.components

StyledRect {
    id: root

    property real level: 0

    Layout.fillWidth: true
    implicitHeight: 6
    radius: 3
    color: Theme.colors.m3surfaceContainerHighest

    Rectangle {
        anchors.left: parent.left
        anchors.top: parent.top
        anchors.bottom: parent.bottom
        radius: 3
        width: Math.max(0, Math.min(1, root.level)) * parent.width
        color: root.level > 0.96 ? Theme.colors.m3error : root.level > 0.8 ? Theme.colors.m3tertiary : Theme.colors.m3primary
        Behavior on width { NumberAnimation { duration: Theme.duration("expressiveFastEffects") } }
    }
}
