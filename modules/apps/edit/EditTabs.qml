import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/edittabs.js" as B

Item {
    id: root

    required property var docs
    required property int current
    signal picked(int index)
    signal closing(int index)
    signal adding()
    signal moving(int from, int to)
    signal menu(int index, real x, real y)
    required property var nameOf

    implicitHeight: 40
    readonly property real room: width - plus.width - Theme.spacing.small
    readonly property real tabWidth: Math.max(132, Math.min(220, room / Math.max(1, docs.length)))
    readonly property real most: Math.max(0, tabWidth * docs.length - room)
    property real shift: 0

    function roll(by: real): void { shift = Math.max(0, Math.min(most, shift + by)); }
    function reach(): void {
        const from = current * tabWidth;
        roll(from < shift ? from - shift : from + tabWidth > shift + room ? from + tabWidth - room - shift : 0);
    }
    onCurrentChanged: reach()
    onRoomChanged: reach()
    onDocsChanged: Qt.callLater(reach)

    WheelHandler { acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad; onWheel: e => root.roll(-(e.angleDelta.y || e.angleDelta.x)) }
    Item {
        id: strip
        anchors { left: parent.left; top: parent.top; bottom: parent.bottom; bottomMargin: -Theme.rounding.normal }
        width: Math.min(root.room, root.tabWidth * root.docs.length)
        clip: true
        Row {
            id: row
            x: -root.shift
            anchors { bottom: parent.bottom; bottomMargin: Theme.rounding.normal; top: parent.top; topMargin: Theme.spacing.small }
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
                            acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
                            onActivated: m => {
                                if (tab.dragged) return;
                                if (m.button === Qt.MiddleButton) root.closing(tab.index);
                                else if (m.button === Qt.RightButton) { const p = mapToItem(null, m.x, m.y); root.menu(tab.index, p.x, p.y); }
                                else root.picked(tab.index);
                            }
                            onReleased: {
                                tab.dragged = tab.dragging;
                                const to = Math.max(0, Math.min(root.docs.length - 1, tab.index + Math.round(tab.dragX / root.tabWidth)));
                                tab.dragX = 0;
                                if (tab.dragged && to !== tab.index) root.moving(tab.index, to);
                            }
                        }
                    }
                    Rectangle { visible: tab.modelData.tint > 0; anchors { left: parent.left; right: parent.right; top: parent.top; leftMargin: 10; rightMargin: 10 } height: 3; radius: 2; color: B.TINTS[tab.modelData.tint] || "transparent" }
                    Row {
                        anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; leftMargin: Theme.padding.normal; rightMargin: Theme.spacing.small }
                        spacing: Theme.spacing.small
                        MaterialIcon { id: sign; visible: tab.modelData.pinned || tab.modelData.locked; anchors.verticalCenter: parent.verticalCenter; icon: tab.modelData.locked ? "lock" : "keep"; font.pixelSize: 14; color: Theme.colors.m3onSurfaceVariant }
                        Rectangle {
                            anchors.verticalCenter: parent.verticalCenter
                            width: 8; height: 8; radius: 4
                            color: tab.modelData.changed ? Theme.colors.m3primary : "transparent"
                        }
                        StyledText {
                            anchors.verticalCenter: parent.verticalCenter
                            width: parent.width - 8 - Theme.spacing.small - (close.visible ? close.width + Theme.spacing.small : 0) - (sign.visible ? sign.width + Theme.spacing.small : 0)
                            text: root.nameOf(tab.modelData)
                            elide: Text.ElideRight
                            marquee: false
                            color: tab.shown ? Theme.colors.m3onSurface : Theme.colors.m3onSurfaceVariant
                        }
                        IconButton {
                            id: close
                            visible: !tab.modelData.pinned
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
    }
    IconButton {
        id: plus
        anchors { left: strip.right; leftMargin: Theme.spacing.small; verticalCenter: parent.verticalCenter; verticalCenterOffset: Theme.spacing.small / 2 }
        icon: "add"
        tooltip: I18n.tr("Tab mới")
        onClicked: root.adding()
    }
}
