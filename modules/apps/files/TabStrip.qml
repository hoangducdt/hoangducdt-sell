import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB

Item {
    id: root

    required property var tabSet
    required property string home
    property var special: ({})
    signal picked(int index)
    signal closing(int index)
    signal adding()
    signal moving(int from, int to)
    signal dropped(var urls, string dir)

    implicitHeight: 40
    readonly property real tabWidth: Math.max(96, Math.min(240, (width - plus.width - Theme.spacing.small) / Math.max(1, tabSet.tabs.length)))

    Row {
        id: row
        anchors { left: parent.left; bottom: parent.bottom; top: parent.top; topMargin: Theme.spacing.small }
        Repeater {
            model: root.tabSet.tabs
            delegate: Item {
                id: tab
                required property var modelData
                required property int index
                readonly property bool current: index === root.tabSet.current
                readonly property string place: FB.here(root.tabSet, index)
                readonly property var info: FB.title(place, root.home)
                width: root.tabWidth
                height: row.height
                property real startX: 0
                property real dragX: 0
                property bool dragged: false
                readonly property bool dragging: Math.abs(dragX) >= 12
                z: dragging ? 2 : 0
                transform: Translate { x: tab.dragging ? tab.dragX : 0 }
                StyledRect {
                    anchors { fill: parent; bottomMargin: tab.current ? -Theme.rounding.normal : 0 }
                    radius: Theme.rounding.normal
                    color: tab.current ? Theme.colors.m3surfaceContainer : "transparent"
                    StateLayer {
                        id: press
                        color: tab.current ? "transparent" : Theme.colors.m3onSurface
                        onPressed: m => { tab.startX = mapToItem(root, m.x, 0).x; tab.dragX = 0; tab.dragged = false; }
                        onPositionChanged: m => { if (pressed && (m.buttons & Qt.LeftButton)) tab.dragX = mapToItem(root, m.x, 0).x - tab.startX; }
                        acceptedButtons: Qt.LeftButton | Qt.MiddleButton
                        onActivated: m => { if (!tab.dragged) m.button === Qt.MiddleButton ? root.closing(tab.index) : root.picked(tab.index); }
                        onReleased: {
                            tab.dragged = tab.dragging;
                            const to = Math.max(0, Math.min(root.tabSet.tabs.length - 1, tab.index + Math.round(tab.dragX / root.tabWidth)));
                            tab.dragX = 0;
                            if (tab.dragged && to !== tab.index) root.moving(tab.index, to);
                        }
                    }
                }
                EntryDrop { id: over; radius: Theme.rounding.normal; dir: tab.place; onTook: (urls, dir) => root.dropped(urls, dir) }
                Timer { interval: 700; running: over.containsDrag && !tab.current; onTriggered: root.picked(tab.index) }
                Rectangle {
                    visible: !tab.current && tab.index + 1 !== root.tabSet.current && tab.index < root.tabSet.tabs.length - 1
                    anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                    width: 1; height: parent.height * 0.5
                    color: Theme.colors.m3outlineVariant
                }
                Row {
                    anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; leftMargin: Theme.padding.normal; rightMargin: Theme.spacing.small }
                    spacing: Theme.spacing.small
                    SysIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        size: 18
                        names: tab.info.kind === "trash" ? ["user-trash"] : FB.iconNames({ d: true, p: tab.place }, root.special)
                        fallback: tab.info.kind === "home" ? "home" : tab.info.kind === "root" ? "computer" : tab.info.kind === "trash" ? "delete" : "folder"
                        tint: tab.current ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                    }
                    StyledText {
                        anchors.verticalCenter: parent.verticalCenter
                        width: parent.width - 18 - close.width - Theme.spacing.small * 2
                        text: tab.info.kind === "home" ? I18n.tr("Thư mục nhà") : tab.info.kind === "trash" ? I18n.tr("Thùng rác") : tab.info.kind === "root" ? I18n.tr("Máy tính này") : tab.info.name
                        elide: Text.ElideRight
                        marquee: false
                        color: tab.current ? Theme.colors.m3onSurface : Theme.colors.m3onSurfaceVariant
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
