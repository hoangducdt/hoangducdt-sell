import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/printers.js" as P

// 6.68: printers (CUPS) in the system panel — each printer with its state, the print queue (cancel one
// job, or every job of a printer), add a printer with the system tool (services/Printers.qml).
ColumnLayout {
    id: root
    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        StyledText { Layout.fillWidth: true; text: I18n.tr("Máy in"); size: "larger"; font.weight: Font.DemiBold }
        Chip { text: I18n.tr("Thêm máy in"); icon: "add"; onClicked: { Printers.add(); ShellState.close(); } }
    }
    StyledText {
        visible: !Printers.running || Printers.printers.length === 0
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        color: Theme.colors.m3onSurfaceVariant
        text: !Printers.running ? I18n.tr("Dịch vụ in chưa chạy — bấm Bật (có thể hỏi mật khẩu)")
                                : I18n.tr("Chưa có máy in. Bấm Thêm máy in (máy in mạng thường tự hiện khi bật Avahi).")
    }
    Chip {
        visible: !Printers.running
        text: I18n.tr("Bật"); icon: "power_settings_new"; selected: true; enabled: !SysCfg.busy
        onClicked: SysCfg.setService("cups.socket", true)
    }
    Connections { target: SysCfg; function onBusyChanged() { if (!SysCfg.busy) Printers.refresh(); } }

    Repeater {
        model: Printers.printers
        StyledRect {
            id: pr
            required property var modelData
            readonly property int count: Printers.jobs.filter(j => j.printer === modelData.name).length
            Layout.fillWidth: true
            implicitHeight: prRow.implicitHeight + Theme.padding.normal * 2
            radius: Theme.rounding.normal
            color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            RowLayout {
                id: prRow
                anchors.fill: parent
                anchors.margins: Theme.padding.normal
                spacing: Theme.spacing.small
                MaterialIcon {
                    icon: pr.modelData.state === "disabled" ? "print_disabled" : "print"
                    color: pr.modelData.state === "printing" ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                    font.pixelSize: 22
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        text: pr.modelData.name + (pr.modelData.isDefault ? "  ·  " + I18n.tr("mặc định") : "")
                        font.weight: Font.DemiBold
                    }
                    StyledText {
                        Layout.fillWidth: true
                        elide: Text.ElideRight
                        size: "small"
                        color: pr.modelData.state === "disabled" ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                        text: (pr.modelData.state === "printing" ? I18n.tr("Đang in") : pr.modelData.state === "disabled" ? I18n.tr("Tạm dừng") : I18n.tr("Rảnh"))
                              + (pr.modelData.reason ? " · " + pr.modelData.reason : "")
                              + (pr.count ? " · " + I18n.tr("%1 lệnh in").arg(pr.count) : "")
                    }
                }
                Chip {
                    visible: pr.count > 1
                    text: I18n.tr("Huỷ hết"); icon: "clear_all"
                    onClicked: Printers.cancelAll(pr.modelData.name)
                }
            }
        }
    }

    StyledText {
        visible: Printers.jobs.length > 0
        text: I18n.tr("Hàng đợi in")
        font.weight: Font.DemiBold
        Layout.topMargin: Theme.spacing.small
    }
    Repeater {
        model: Printers.jobs
        RowLayout {
            id: job
            required property var modelData
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            MaterialIcon { icon: job.modelData.printing ? "print" : "schedule"; color: job.modelData.printing ? Theme.colors.m3primary : Theme.colors.m3outline }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { Layout.fillWidth: true; elide: Text.ElideRight; text: job.modelData.id + (job.modelData.printing ? "  ·  " + I18n.tr("đang in") : "") }
                StyledText {
                    Layout.fillWidth: true; elide: Text.ElideRight; size: "small"; color: Theme.colors.m3onSurfaceVariant
                    text: job.modelData.user + " · " + P.sizeText(job.modelData.size)
                }
            }
            IconButton { icon: "close"; padding: 4; tooltip: I18n.tr("Huỷ lệnh in"); onClicked: Printers.cancel(job.modelData.id) }
        }
    }
    StyledText {
        visible: Printers.error !== ""
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: "small"
        color: Theme.colors.m3error
        text: Printers.error
    }
}
