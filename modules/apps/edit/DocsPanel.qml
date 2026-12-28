import QtQuick
import qs.theme
import qs.components

Item {
    id: root

    property var docs: []
    property int current: -1
    required property var nameOf
    property var tints: []
    signal picked(int index)
    signal closing(int index)
    signal menu(int index, real x, real y)

    StyledRect { anchors.fill: parent; radius: 0; color: Theme.colors.m3surfaceContainerLow }
    ListView {
        anchors { fill: parent; margins: Theme.padding.small }
        clip: true
        model: root.docs
        currentIndex: root.current
        boundsBehavior: Flickable.StopAtBounds
        delegate: Rectangle {
            id: item
            required property var modelData
            required property int index
            width: ListView.view.width
            height: 26
            radius: 4
            color: index === root.current ? Qt.alpha(Theme.colors.m3primary, 0.18) : over.containsMouse ? Qt.alpha(Theme.colors.m3primary, 0.08) : "transparent"
            Rectangle { x: 2; width: 3; height: parent.height - 8; radius: 2; anchors.verticalCenter: parent.verticalCenter; color: root.tints[item.modelData.tint] || "transparent" }
            StyledText { anchors { left: parent.left; leftMargin: 10; right: parent.right; rightMargin: 6; verticalCenter: parent.verticalCenter } text: (item.modelData.changed ? "● " : "") + root.nameOf(item.modelData); size: "small"; elide: Text.ElideMiddle; marquee: false }
            MouseArea {
                id: over
                anchors.fill: parent
                hoverEnabled: true
                acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
                cursorShape: Qt.PointingHandCursor
                onClicked: m => { if (m.button === Qt.LeftButton) root.picked(item.index); else if (m.button === Qt.MiddleButton) root.closing(item.index); else { const p = mapToItem(null, m.x, m.y); root.menu(item.index, p.x, p.y); } }
            }
        }
    }
}
