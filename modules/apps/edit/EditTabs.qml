import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/editor.js" as E

Item {
    id: root

    required property var docs
    required property int current
    signal picked(int index)
    signal closing(int index)
    signal adding()
    signal moving(int from, int to)

    implicitHeight: 40
    readonly property real tabWidth: Math.max(96, Math.min(220, (width - plus.width - Theme.spacing.small) / Math.max(1, docs.length)))

    Row {
        id: row
        anchors { left: parent.left; bottom: parent.bottom; top: parent.top; topMargin: Theme.spacing.small }
        Repeater {
            model: root.docs
            delegate: Item {
                id: tab
                required property var modelData
                required property int index
                readonly property bool shown: index === root.current
                property real startX: 0
                property real dragX: 0
                property bool dragged: false
                readonly property bool dragging: Math.abs(dragX) >= 12
                width: root.tabWidth
                height: row.height
                z: dragging ? 2 : 0
                transform: Translate { x: tab.dragging ? tab.dragX : 0 }
                StyledRect {
                    anchors { fill: parent; bottomMargin: tab.shown ? -Theme.rounding.normal : 0 }
                    radius: Theme.rounding.normal
                    color: tab.shown ? Theme.colors.m3surfaceContainer : "transparent"
                    StateLayer {
                        color: tab.shown ? "transparent" : Theme.colors.m3onSurface
                        onPressed: m => { tab.startX = mapToItem(root, m.x, 0).x; tab.dragX = 0; tab.dragged = false; }
                        onPositionChanged: m => { if (pressed && (m.buttons & Qt.LeftButton)) tab.dragX = mapToItem(root, m.x, 0).x - tab.startX; }
                        onActivated: m => { if (!tab.dragged) m.button === Qt.MiddleButton ? root.closing(tab.index) : root.picked(tab.index); }
                        onReleased: {
                            tab.dragged = tab.dragging;
                            const to = Math.max(0, Math.min(root.docs.length - 1, tab.index + Math.round(tab.dragX / root.tabWidth)));
                            tab.dragX = 0;
                            if (tab.dragged && to !== tab.index) root.moving(tab.index, to);
                        }
                    }
                }
                Row {
                    anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; leftMargin: Theme.padding.normal; rightMargin: Theme.spacing.small }
                    spacing: Theme.spacing.small
                    Rectangle {
                        anchors.verticalCenter: parent.verticalCenter
                        width: 8; height: 8; radius: 4
                        color: tab.modelData.changed ? Theme.colors.m3primary : "transparent"
                    }
                    StyledText {
                        anchors.verticalCenter: parent.verticalCenter
                        width: parent.width - 8 - close.width - Theme.spacing.small * 2
                        text: tab.modelData.file ? E.nameOf(tab.modelData.file) : I18n.tr("Chưa đặt tên") + " " + tab.modelData.number
                        elide: Text.ElideRight
                        marquee: false
                        color: tab.shown ? Theme.colors.m3onSurface : Theme.colors.m3onSurfaceVariant
                    }
                    IconButton {
                        id: close
                        anchors.verticalCenter: parent.verticalCenter
                        icon: "close"
                        iconSize: 16
                        tooltip: I18n.tr("Đóng tab")
                        onClicked: root.closing(tab.index)
                    }
                }
            }
        }
    }
    IconButton {
        id: plus
        anchors { left: row.right; leftMargin: Theme.spacing.small; verticalCenter: row.verticalCenter }
        icon: "add"
        tooltip: I18n.tr("Tab mới")
        onClicked: root.adding()
    }
}
