import QtQuick
import qs.theme
import qs.services
import qs.components

StyledRect {
    id: root

    property var files: []
    property int current: -1
    signal picked(int i)

    radius: Theme.rounding.normal
    color: Theme.colors.m3surfaceContainer
    onVisibleChanged: if (visible) Qt.callLater(() => list.positionViewAtIndex(Math.max(0, current), ListView.Center))

    StyledText {
        id: head
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
        text: I18n.tr("Danh sách phát") + " · " + root.files.length
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
    }
    ListView {
        id: list
        anchors { left: parent.left; right: parent.right; top: head.bottom; bottom: parent.bottom; margins: Theme.padding.small }
        clip: true
        model: root.files
        boundsBehavior: Flickable.StopAtBounds
        delegate: StyledRect {
            id: row
            required property string modelData
            required property int index
            readonly property bool now: index === root.current
            width: list.width
            height: 34
            radius: Theme.rounding.small
            color: now ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"
            StyledText {
                anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: Theme.padding.normal }
                text: row.modelData.split("/").pop()
                elide: Text.ElideMiddle
                color: row.now ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface
            }
            StateLayer { onActivated: root.picked(row.index) }
        }
    }
}
