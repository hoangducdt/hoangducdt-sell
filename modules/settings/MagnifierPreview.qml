import QtQuick
import Quickshell.Widgets
import qs.theme
import qs.components

ClippingRectangle {
    id: root

    readonly property bool lens: parent?.optValue === "lens"
    width: parent?.availWidth ?? 120
    height: parent?.availHeight ?? 60
    radius: 8
    color: Theme.colors.m3surfaceContainerLow

    MaterialIcon { anchors.centerIn: parent; icon: "landscape"; font.pixelSize: root.lens ? 26 : 70; color: Theme.colors.m3onSurfaceVariant }
    ClippingRectangle {
        visible: root.lens
        anchors.centerIn: parent
        width: 46; height: 46
        radius: 23
        color: Theme.colors.m3surfaceContainerLow
        border.width: 2
        border.color: Theme.colors.m3primary
        MaterialIcon { anchors.centerIn: parent; icon: "landscape"; font.pixelSize: 58; color: Theme.colors.m3onSurfaceVariant }
    }
}
