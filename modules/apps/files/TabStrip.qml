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
                readonly property var info: FB.title(FB.here(root.tabSet, index), root.home)
                width: root.tabWidth
                height: row.height
                StyledRect {
                    anchors { fill: parent; bottomMargin: tab.current ? -Theme.rounding.normal : 0 }
                    radius: Theme.rounding.normal
                    color: tab.current ? Theme.colors.m3surfaceContainer : "transparent"
                    StateLayer {
                        disabled: tab.current
                        onActivated: m => m.button === Qt.MiddleButton ? root.closing(tab.index) : root.picked(tab.index)
                    }
                }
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
                        names: FB.iconNames({ d: true, p: FB.here(root.tabSet, tab.index) }, root.special)
                        fallback: tab.info.kind === "home" ? "home" : tab.info.kind === "root" ? "computer" : "folder"
                        tint: tab.current ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                    }
                    StyledText {
                        anchors.verticalCenter: parent.verticalCenter
                        width: parent.width - 18 - close.width - Theme.spacing.small * 2
                        text: tab.info.kind === "home" ? I18n.tr("Thư mục nhà") : tab.info.kind === "root" ? I18n.tr("Máy tính") : tab.info.name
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
