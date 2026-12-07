import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.components

// One row of the launcher's app menu.
StyledRect {
    id: mr
    property string icon
    property string label
    signal picked
    Layout.fillWidth: true
    implicitHeight: 36
    radius: Theme.rounding.small
    color: "transparent"
    RowLayout {
        anchors.fill: parent
        anchors.leftMargin: 8
        spacing: Theme.spacing.small
        MaterialIcon { icon: mr.icon; font.pixelSize: 18; color: Theme.colors.m3primary }
        StyledText { Layout.fillWidth: true; text: mr.label; elide: Text.ElideRight }
    }
    StateLayer { radius: mr.radius; onActivated: mr.picked() }
}
