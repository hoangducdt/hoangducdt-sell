import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/printers.js" as P

ColumnLayout {
    id: root

    property var printer: ({})
    property bool open: false
    signal toggled()
    readonly property int waiting: Printers.jobs.filter(j => j.printer === printer.name).length
    readonly property var choices: Printers.options[printer.name] ?? null
    readonly property var sideNames: ({ "one-sided": I18n.tr("Một mặt"), "two-sided-long-edge": I18n.tr("Hai mặt, lật cạnh dài"), "two-sided-short-edge": I18n.tr("Hai mặt, lật cạnh ngắn") })

    spacing: Theme.spacing.small
    onOpenChanged: if (open) { Printers.readOptions(printer.name); label.text = printer.title; }

    SettingRow {
        icon: "print"
        title: root.printer.title + (root.printer.isDefault ? " · " + I18n.tr("Mặc định") : "")
        description: (root.printer.state === "printing" ? I18n.tr("Đang in") : root.printer.state === "disabled" ? I18n.tr("Đã dừng") : I18n.tr("Sẵn sàng"))
            + (root.printer.reason ? " · " + root.printer.reason : "") + (root.waiting ? " · " + I18n.tr("%1 lệnh in").arg(root.waiting) : "")
        Chip { visible: !root.printer.isDefault; text: I18n.tr("Đặt mặc định"); icon: "check"; onClicked: Printers.setDefault(root.printer.name) }
        Chip { text: I18n.tr("In trang thử"); icon: "description"; onClicked: Printers.testPage(root.printer.name) }
        IconButton { visible: root.waiting > 0; icon: "cancel"; padding: 4; tooltip: I18n.tr("Huỷ hết lệnh in"); onClicked: Printers.cancelAll(root.printer.name) }
        IconButton { icon: root.open ? "expand_less" : "tune"; padding: 4; toggled: root.open; tooltip: I18n.tr("Tuỳ chọn"); onClicked: root.toggled() }
    }
    ColumnLayout {
        visible: root.open
        Layout.fillWidth: true
        Layout.leftMargin: Theme.padding.extraLarge
        spacing: Theme.spacing.small
        RowLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            InputPill { id: label; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: I18n.tr("Tên máy in"); onAccepted: Printers.rename(root.printer.name, text) }
            Chip { text: I18n.tr("Đổi tên"); icon: "edit"; enabled: !Printers.working && P.cleanTitle(label.text) !== "" && P.cleanTitle(label.text) !== root.printer.title; opacity: enabled ? 1 : 0.5; onClicked: Printers.rename(root.printer.name, label.text) }
            ConfirmChip { label: I18n.tr("Bỏ máy in"); confirmLabel: I18n.tr("Bấm lần nữa để bỏ"); idleIcon: "delete"; enabled: !Printers.working; onConfirmed: Printers.remove(root.printer.name) }
        }
        StyledText { visible: root.choices !== null && root.choices.papers.length > 0; text: I18n.tr("Khổ giấy"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        Flow {
            visible: root.choices !== null && root.choices.papers.length > 0
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Repeater {
                model: root.choices?.papers ?? []
                Chip { required property string modelData; text: modelData; selected: root.choices.paper === modelData; onClicked: Printers.setPaper(root.printer.name, modelData) }
            }
        }
        StyledText { visible: root.choices !== null && root.choices.sides.length > 1; text: I18n.tr("In hai mặt"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        Flow {
            visible: root.choices !== null && root.choices.sides.length > 1
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            Repeater {
                model: root.choices?.sides ?? []
                Chip { required property string modelData; text: root.sideNames[modelData]; selected: root.choices.side === modelData; onClicked: Printers.setSides(root.printer.name, modelData) }
            }
        }
        StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3outline; text: root.printer.uri }
    }
}
