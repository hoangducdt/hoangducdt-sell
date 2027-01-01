import QtQuick
import qs.theme

Rectangle {
    id: root
    property real share: 0
    property bool idle: false
    radius: height / 2
    color: Theme.colors.m3surfaceContainerHighest
    Rectangle {
        width: root.share > 0 ? Math.max(height, parent.width * root.share) : 0
        height: parent.height
        radius: height / 2
        color: root.idle ? Theme.colors.m3outline : Theme.colors.m3primary
        Behavior on width { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
    }
}
