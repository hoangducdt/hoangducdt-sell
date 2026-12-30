import QtQuick
import qs.theme
import qs.components

StyledRect {
    id: root

    property string icon: ""
    property string text: ""
    property bool menu: true
    property bool toggled: false
    signal clicked()

    anchors.verticalCenter: parent?.verticalCenter
    implicitWidth: row.implicitWidth + Theme.padding.normal * 2
    implicitHeight: 32
    radius: Theme.rounding.small
    color: toggled ? Theme.colors.m3secondaryContainer : "transparent"

    Row {
        id: row
        anchors.centerIn: parent
        spacing: Theme.spacing.small
        MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: root.icon; font.pixelSize: 18; color: Theme.colors.m3onSurface }
        StyledText { visible: root.text !== ""; anchors.verticalCenter: parent.verticalCenter; text: root.text; marquee: false }
        MaterialIcon { visible: root.menu; anchors.verticalCenter: parent.verticalCenter; icon: "expand_more"; font.pixelSize: 16; color: Theme.colors.m3onSurfaceVariant }
    }
    StateLayer { onActivated: root.clicked() }
}
