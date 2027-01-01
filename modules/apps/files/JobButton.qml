import QtQuick
import qs.theme
import qs.services
import qs.components

StyledRect {
    id: root

    property string text
    property string icon: ""
    property string tone: "plain"
    readonly property color ink: tone === "main" ? Theme.colors.m3onPrimary : tone === "danger" ? Theme.colors.m3error : Theme.colors.m3onSurface
    signal clicked

    implicitHeight: 38
    implicitWidth: row.implicitWidth + Theme.padding.large * 2
    radius: Theme.rounding.full
    color: tone === "main" ? Theme.colors.m3primary : Theme.colors.m3surfaceContainerHighest

    Row {
        id: row
        anchors.centerIn: parent
        spacing: Theme.spacing.small
        MaterialIcon { anchors.verticalCenter: parent.verticalCenter; visible: root.icon !== ""; icon: root.icon; fill: 1; font.pixelSize: 18; color: root.ink }
        StyledText { anchors.verticalCenter: parent.verticalCenter; text: root.text; font.weight: Font.Medium; color: root.ink; marquee: false }
    }
    StateLayer { color: root.ink; onActivated: { Sounds.play("click"); root.clicked(); } }
}
