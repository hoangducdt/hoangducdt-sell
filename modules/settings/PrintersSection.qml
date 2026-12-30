import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    property string chosen: ""
    onVisibleChanged: if (visible) Printers.refresh()
    Timer { interval: 3000; repeat: true; running: sec.visible && Printers.available; onTriggered: Printers.refresh() }

    SectionTitle { text: "Máy in" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
        color: Printers.error || !Printers.running ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
        text: Printers.error || (!Printers.running ? I18n.tr("Dịch vụ in chưa chạy — bấm Bật (có thể hỏi mật khẩu)")
            : Printers.notice ? I18n.tr("Đã gửi trang thử tới %1").arg(Printers.notice)
            : Printers.printers.length === 0 ? I18n.tr("Chưa có máy in. Bấm Tìm máy in để dò trong mạng.") : "")
        visible: text !== ""
    }
    Chip {
        visible: Printers.available && !Printers.running && !Printers.error
        text: I18n.tr("Bật"); icon: "power_settings_new"; selected: true; enabled: !SysCfg.busy
        onClicked: SysCfg.setService("cups.socket", true)
    }
    Repeater {
        model: Printers.printers
        PrinterRow {
            required property var modelData
            Layout.fillWidth: true
            printer: modelData
            open: sec.chosen === modelData.name
            onToggled: sec.chosen = open ? "" : modelData.name
        }
    }
    PrinterAddSection { visible: Printers.running; Layout.fillWidth: true }
}
