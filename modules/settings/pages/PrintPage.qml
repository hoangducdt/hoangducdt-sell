import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import ".."

ColumnLayout {
    spacing: Theme.spacing.small

    SettingRow {
        visible: !Printers.available
        icon: "print_disabled"; title: I18n.tr("Chưa cài dịch vụ in")
        description: I18n.tr("Cần gói cups để thêm và dùng máy in")
        Chip { visible: !Software.busy; text: I18n.tr("Cài"); icon: "download"; selected: true; onClicked: Software.installPackages(["cups"]) }
    }
    PrintersSection { visible: Printers.available; Layout.fillWidth: true }
}
