import QtQuick
import qs.theme
import qs.components
import "../../../lib/fileops.js" as O

Rectangle {
    id: root

    property var entry: null
    property int size: 16
    readonly property var badge: O.cloudBadge(entry)

    visible: badge !== null
    width: size + 2
    height: size + 2
    radius: width / 2
    color: Theme.colors.m3surface
    MaterialIcon {
        anchors.centerIn: parent
        icon: root.badge ? root.badge.icon : ""
        fill: root.badge ? root.badge.fill : 0
        font.pixelSize: root.size
        color: !root.badge ? "transparent" : root.badge.tone === "good" ? Theme.colors.m3primary : root.badge.tone === "bad" ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
    }
}
