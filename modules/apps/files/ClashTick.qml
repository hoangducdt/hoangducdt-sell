import QtQuick
import qs.theme
import qs.components

Item {
    id: root
    property string text: ""
    property bool on: false
    signal toggled()
    implicitWidth: row.implicitWidth + Theme.spacing.small * 2
    implicitHeight: 30
    Row {
        id: row
        x: Theme.spacing.small
        anchors.verticalCenter: parent.verticalCenter
        spacing: Theme.spacing.small
        MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: root.on ? "check_box" : "check_box_outline_blank"; fill: root.on ? 1 : 0; color: root.on ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant }
        StyledText { anchors.verticalCenter: parent.verticalCenter; text: root.text; marquee: false }
    }
    StateLayer { radius: Theme.rounding.small; says: root.text; role: Accessible.CheckBox; checked: root.on; onActivated: root.toggled() }
}
