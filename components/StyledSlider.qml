import QtQuick
import QtQuick.Controls
import qs.theme

Slider {
    id: root

    property string icon: ""
    property real track: 6

    implicitHeight: 22
    implicitWidth: 200

    background: Item {
        x: root.leftPadding
        y: root.topPadding + root.availableHeight / 2 - height / 2
        width: root.availableWidth
        height: root.track

        Rectangle {
            anchors.fill: parent
            radius: height / 2
            color: Theme.colors.m3surfaceContainerHighest
        }
        Rectangle {
            width: Math.max(height, root.visualPosition * parent.width)
            height: parent.height
            radius: height / 2
            color: Theme.colors.m3primary
        }
    }

    handle: Rectangle {
        x: root.leftPadding + root.visualPosition * (root.availableWidth - width)
        y: root.topPadding + root.availableHeight / 2 - height / 2
        implicitWidth: root.pressed || root.hovered ? 18 : 16
        implicitHeight: implicitWidth
        radius: width / 2
        color: Theme.colors.m3onPrimary
        border.width: 4
        border.color: Theme.colors.m3primary
        Rectangle { visible: root.visualFocus; anchors.fill: parent; anchors.margins: -4; radius: width / 2; color: "transparent"; border.width: 2; border.color: Theme.colors.m3primary }
        Behavior on implicitWidth { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(120 * Theme.animScale) } }
    }
}
