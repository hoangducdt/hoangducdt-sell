import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/kdeconnect.js" as K

// 6.29: phones paired over KDE Connect (services/KdeConnect.qml): battery, ping, ring, send a file.
ColumnLayout {
    id: root
    spacing: 2

    StyledText { text: I18n.tr("Điện thoại (KDE Connect)"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
    Repeater {
        model: KdeConnect.devices
        StyledRect {
            id: row
            required property var modelData
            Layout.fillWidth: true
            implicitHeight: 44
            radius: Theme.rounding.normal
            color: Theme.colors.m3surfaceContainerHigh
            opacity: modelData.online ? 1 : 0.6
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.small
                spacing: Theme.spacing.small
                MaterialIcon { icon: K.batteryIcon(row.modelData.battery, row.modelData.charging); font.pixelSize: 20; color: Theme.colors.m3tertiary }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { Layout.fillWidth: true; text: row.modelData.name; elide: Text.ElideRight }
                    StyledText {
                        Layout.fillWidth: true
                        text: !row.modelData.online ? I18n.tr("Không kết nối") : row.modelData.battery >= 0 ? I18n.tr("Pin %1%").arg(row.modelData.battery) + (row.modelData.charging ? " · " + I18n.tr("đang sạc") : "") : I18n.tr("Đã kết nối")
                        size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight
                    }
                }
                IconButton { visible: row.modelData.online; icon: "notifications_active"; padding: 4; onClicked: KdeConnect.act(row.modelData.id, "ping", "") }
                IconButton { visible: row.modelData.online; icon: "ring_volume"; padding: 4; onClicked: KdeConnect.act(row.modelData.id, "ring", "") }
                IconButton { visible: row.modelData.online; icon: "upload_file"; padding: 4; onClicked: KdeConnect.share(row.modelData.id) }
                // 6.77: the clipboard's text / link
                IconButton { visible: row.modelData.online; icon: "content_paste_go"; padding: 4; tooltip: I18n.tr("Gửi nội dung clipboard (chữ / link)"); onClicked: KdeConnect.sendClipboard(row.modelData.id) }
            }
        }
    }
    StyledText { Layout.fillWidth: true; visible: KdeConnect.error !== ""; text: KdeConnect.error; size: "small"; color: Theme.colors.m3error; wrapMode: Text.Wrap }
}
