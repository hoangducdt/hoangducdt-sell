import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/netdrives.js" as N

// 6.78: network / cloud drives (services/NetDrives.qml) on the system panel: mount / unmount,
// open (mounted first when needed). Added in Settings → Hệ thống → Ổ mạng & đám mây.
ColumnLayout {
    id: root
    signal opened()
    spacing: 2
    onVisibleChanged: if (visible) NetDrives.refresh()
    Component.onCompleted: if (visible) NetDrives.refresh()

    Repeater {
        model: NetDrives.list
        StyledRect {
            id: nd
            required property var modelData
            readonly property bool working: NetDrives.busy === modelData.url
            readonly property bool on: NetDrives.isMounted(modelData)
            Layout.fillWidth: true
            implicitHeight: 48
            radius: Theme.rounding.normal
            color: Theme.colors.m3surfaceContainerHigh
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.small
                spacing: Theme.spacing.small
                MaterialIcon { icon: N.kindOf(nd.modelData.url) === "rclone" ? "cloud" : "lan"; fill: nd.on ? 1 : 0; font.pixelSize: 20; color: nd.on ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { Layout.fillWidth: true; text: nd.modelData.name; elide: Text.ElideRight }
                    StyledText {
                        Layout.fillWidth: true
                        text: (nd.working ? I18n.tr("Đang xử lý…") : nd.on ? I18n.tr("Đã gắn") : I18n.tr("chưa gắn")) + " · " + nd.modelData.url
                        size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideMiddle
                    }
                }
                IconButton { visible: nd.on; icon: "folder_open"; padding: 6; disabled: nd.working; onClicked: { root.opened(); NetDrives.open(nd.modelData); } }
                IconButton { icon: nd.on ? "link_off" : "link"; padding: 6; disabled: nd.working; tooltip: nd.on ? I18n.tr("Ngắt") : I18n.tr("Gắn"); onClicked: NetDrives.toggle(nd.modelData) }
            }
        }
    }
    StyledText {
        Layout.fillWidth: true
        visible: NetDrives.error !== ""
        text: NetDrives.error
        size: "small"; color: Theme.colors.m3error; wrapMode: Text.Wrap
    }
}
