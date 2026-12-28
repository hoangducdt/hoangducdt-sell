import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/printers.js" as P

ColumnLayout {
    id: root

    property bool byHand: false
    property bool bad: false
    readonly property var news: Printers.found.filter(f => !P.isAdded(f, Printers.printers))
    spacing: Theme.spacing.small

    function go(): void {
        const uri = P.addressOf(address.text);
        bad = uri === "";
        if (!bad) Printers.add(uri, P.cleanTitle(label.text) || address.text.trim());
    }
    Connections { target: Printers; function onAdded(name: string) { root.byHand = false; address.text = ""; label.text = ""; Printers.find(); } }

    SettingRow {
        icon: "add"
        title: I18n.tr("Thêm máy in")
        description: Printers.working ? (Printers.workingOn ? I18n.tr("Đang làm việc với %1, có thể mất một phút…").arg(Printers.workingOn) : "")
            : Printers.finding ? I18n.tr("Đang tìm trong mạng và cổng USB…") : Printers.looked && !root.news.length ? I18n.tr("Không thấy máy in mới nào. Máy in phải đang bật và chung mạng.") : I18n.tr("In không cần driver (IPP Everywhere, AirPrint)")
        Chip { visible: Printers.canFind; text: I18n.tr("Tìm máy in"); icon: "search"; selected: Printers.printers.length === 0; enabled: !Printers.finding && !Printers.working; opacity: enabled ? 1 : 0.5; onClicked: Printers.find() }
        Chip { text: root.byHand ? I18n.tr("Thôi") : I18n.tr("Nhập địa chỉ"); icon: root.byHand ? "close" : "edit"; onClicked: { root.byHand = !root.byHand; root.bad = false; if (root.byHand) address.field.forceActiveFocus(); } }
    }
    Repeater {
        model: root.news
        SettingRow {
            required property var modelData
            Layout.leftMargin: Theme.padding.extraLarge
            icon: "print_add"
            title: modelData.title
            description: modelData.model + (modelData.driverless ? "" : " · " + I18n.tr("máy này cần driver"))
            Chip {
                text: modelData.driverless ? I18n.tr("Thêm") : I18n.tr("Trang quản trị CUPS")
                icon: modelData.driverless ? "add" : "open_in_new"
                enabled: !Printers.working; opacity: enabled ? 1 : 0.5
                onClicked: modelData.driverless ? Printers.add(modelData.uri, modelData.title) : Printers.openAdmin()
            }
        }
    }
    RowLayout {
        visible: root.byHand
        Layout.fillWidth: true
        Layout.leftMargin: Theme.padding.extraLarge
        spacing: Theme.spacing.small
        InputPill { id: address; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: I18n.tr("Địa chỉ IP hoặc ipp://…"); error: root.bad; onTextChanged: root.bad = false; onAccepted: root.go() }
        InputPill { id: label; Layout.fillWidth: true; implicitHeight: 40; fontSize: Theme.fontSize.normal; placeholder: I18n.tr("Tên máy in"); onAccepted: root.go() }
        Chip { text: I18n.tr("Thêm"); selected: true; enabled: !Printers.working; opacity: enabled ? 1 : 0.5; onClicked: root.go() }
    }
    SettingRow {
        icon: "build"
        title: I18n.tr("Máy in cũ cần driver")
        description: I18n.tr("Mở trang quản trị của CUPS để chọn driver")
        Chip { text: I18n.tr("Mở"); icon: "open_in_new"; onClicked: Printers.openAdmin() }
    }
}
