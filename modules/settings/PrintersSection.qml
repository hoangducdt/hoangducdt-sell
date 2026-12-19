import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// 6.157.9: printers in Settings (lib/printers.js, services/Printers.qml) — only when CUPS is installed: the
// printers (state, why stopped), the person's default one (lpoptions, no root), a test page, the queue; adding /
// removing / a printer's options stay in the system tool (system-config-printer, else CUPS's web page).
ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    onVisibleChanged: if (visible) Printers.refresh()
    Timer { interval: 3000; repeat: true; running: sec.visible && Printers.available; onTriggered: Printers.refresh() }

    SectionTitle { text: "Máy in" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
        color: Printers.error || !Printers.running ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
        text: Printers.error || (!Printers.running ? I18n.tr("Dịch vụ in chưa chạy — bấm Bật (có thể hỏi mật khẩu)")
            : Printers.notice ? I18n.tr("Đã gửi trang thử tới %1").arg(Printers.notice)
            : Printers.printers.length === 0 ? I18n.tr("Chưa có máy in. Máy in trong mạng thường tự hiện khi bấm Thêm máy in.") : "")
        visible: text !== ""
    }
    // (5.96.2: the service turned on here — systemctl through SysCfg, polkit asks — not a command to type)
    Chip {
        visible: Printers.available && !Printers.running && !Printers.error
        text: I18n.tr("Bật"); icon: "power_settings_new"; selected: true; enabled: !SysCfg.busy
        onClicked: SysCfg.setService("cups.socket", true)
    }
    Repeater {
        model: Printers.printers
        SettingRow {
            required property var modelData
            icon: "print"
            title: modelData.name + (modelData.isDefault ? " · " + I18n.tr("Mặc định") : "")
            description: (modelData.state === "printing" ? I18n.tr("Đang in") : modelData.state === "disabled" ? I18n.tr("Đã dừng") : I18n.tr("Sẵn sàng"))
                + (modelData.reason ? " · " + modelData.reason : "")
                + (Printers.jobs.filter(j => j.printer === modelData.name).length ? " · " + I18n.tr("%1 lệnh in").arg(Printers.jobs.filter(j => j.printer === modelData.name).length) : "")
            Chip { visible: !modelData.isDefault; text: I18n.tr("Đặt mặc định"); icon: "check"; onClicked: Printers.setDefault(modelData.name) }
            Chip { text: I18n.tr("In trang thử"); icon: "description"; onClicked: Printers.testPage(modelData.name) }
            IconButton { visible: Printers.jobs.some(j => j.printer === modelData.name); icon: "cancel"; padding: 4; onClicked: Printers.cancelAll(modelData.name) }
        }
    }
    SettingRow {
        icon: "add"; title: I18n.tr("Thêm máy in")
        description: I18n.tr("Máy in mạng hoặc USB; bỏ máy in, tuỳ chọn khổ giấy / chất lượng cũng ở đó") + (Printers.haveTool ? "" : " · http://localhost:631")
        Chip { text: I18n.tr("Thêm máy in"); icon: "open_in_new"; selected: Printers.printers.length === 0; onClicked: Printers.add() }
    }
}
