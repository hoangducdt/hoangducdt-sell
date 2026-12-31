import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import qs.theme
import qs.components
import "../../../lib/filebrowser.js" as FB

StyledRect {
    id: root

    default property alias rows: col.data
    property point at: Qt.point(0, 0)
    readonly property real gap: Theme.spacing.small

    x: FB.menuPos(at.x, width, parent.width, gap)
    y: FB.menuPos(at.y, height, parent.height, gap)
    width: 240
    height: Math.min(col.implicitHeight + Theme.padding.small * 2, parent.height - gap * 2)
    radius: Theme.rounding.normal
    color: Theme.colors.m3surfaceContainerHigh
    onVisibleChanged: if (visible) flick.contentY = 0

    MouseArea { anchors.fill: parent }
    Flickable {
        id: flick
        anchors { fill: parent; margins: Theme.padding.small }
        contentHeight: col.implicitHeight
        interactive: contentHeight > height
        boundsBehavior: Flickable.StopAtBounds
        clip: true
        ScrollBar.vertical: ScrollBar { visible: flick.interactive; contentItem: Rectangle { implicitWidth: 4; radius: 2; color: Qt.alpha(Theme.colors.m3onSurface, 0.35) } background: null }
        ColumnLayout {
            id: col
            width: flick.width
            spacing: 0
        }
    }
}
