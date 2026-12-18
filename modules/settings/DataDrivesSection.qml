import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/fstab.js" as T

// 6.157.8: data drives mounted at every start (lib/fstab.js, services/DataDrives.qml): the ones in /etc/fstab
// (the shell's / the installer's removable here, the system's shown only), the drives that could be added.
ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    onVisibleChanged: DataDrives.watching = visible
    Component.onDestruction: DataDrives.watching = false

    property string msg: ""

    SectionTitle { text: "Ổ dữ liệu tự gắn" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
        color: sec.msg || DataDrives.error || !DataDrives.helper ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
        text: sec.msg || DataDrives.error || (!DataDrives.helper ? I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh")
            : I18n.tr("Ổ gắn mỗi lần khởi động (ghi vào /etc/fstab theo UUID, có sao lưu; ổ vắng mặt không làm chậm khởi động). Cần xác thực."))
    }
    Repeater {
        model: DataDrives.entries.filter(e => e.ours)
        SettingRow {
            required property var modelData
            icon: "hard_drive"; title: modelData.mount
            description: modelData.uuid
            Chip { text: I18n.tr("Mở"); icon: "folder_open"; onClicked: Qt.openUrlExternally("file://" + modelData.mount) }
            IconButton { icon: "link_off"; padding: 4; enabled: !DataDrives.busy && DataDrives.helper; onClicked: sec.msg = DataDrives.remove(modelData) }
        }
    }
    StyledText {
        visible: DataDrives.entries.some(e => !e.ours && /^\/(mnt|media)\//.test(e.mount))
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Ổ khác trong /etc/fstab (ghi tay — không sửa ở đây): %1").arg(DataDrives.entries.filter(e => !e.ours && /^\/(mnt|media)\//.test(e.mount)).map(e => e.mount).join(", "))
    }

    SectionTitle { text: "Thêm ổ" }
    StyledText {
        visible: DataDrives.parts.length === 0
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Không còn phân vùng dữ liệu nào chưa tự gắn.")
    }
    Repeater {
        model: DataDrives.parts
        SettingRow {
            id: partRow
            required property var modelData
            icon: modelData.removable ? "usb" : "storage"
            title: (modelData.label || modelData.path) + " · " + modelData.fstype + " · " + modelData.size
            description: modelData.path + (modelData.mount ? " · " + I18n.tr("đang gắn ở %1").arg(modelData.mount) : "")
                + (modelData.windows ? " · " + I18n.tr("ổ Windows: tắt Fast Startup của Windows trước, không thì có thể hỏng dữ liệu") : "")
                + (modelData.removable ? " · " + I18n.tr("ổ rời: vắng mặt lúc khởi động thì bỏ qua") : "")
            TextBox { id: mpBox; boxWidth: 180; text: T.defaultMount(partRow.modelData, DataDrives.entries) }
            Chip {
                text: I18n.tr("Tự gắn"); icon: "add"; selected: true
                enabled: !DataDrives.busy && DataDrives.helper && T.mountOk(mpBox.text, DataDrives.entries)
                onClicked: sec.msg = DataDrives.add(partRow.modelData, mpBox.text)
            }
        }
    }
}
