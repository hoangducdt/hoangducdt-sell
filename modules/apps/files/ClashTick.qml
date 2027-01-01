import QtQuick
import qs.theme
import qs.components

Item {
    id: root
    property string text: ""
    property bool on: false
    signal toggled()
    implicitWidth: row.implicitWidth
    implicitHeight: 30
    Row {
        id: row
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.spacing.small
        MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: root.on ? "check_box" : "check_box_outline_blank"; fill: root.on ? 1 : 0; color: root.on ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant }
        StyledText { anchors.verticalCenter: parent.verticalCenter; text: root.text; marquee: false }
    }
    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: root.toggled() }
}
