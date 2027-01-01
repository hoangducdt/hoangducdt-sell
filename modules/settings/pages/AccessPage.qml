import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."

ColumnLayout {
    spacing: Theme.spacing.small

    SectionTitle { text: "Trợ năng" }
    SettingRow {
        icon: "text_increase"; title: I18n.tr("Chữ lớn")
        description: I18n.tr("Tăng cỡ chữ của shell và ứng dụng GTK; tắt thì về cỡ trước đó")
        StyledSwitch { checked: A11y.largeText; onToggled: A11y.setLarge(checked) }
    }
    SettingRow {
        icon: "motion_photos_off"; title: I18n.tr("Giảm chuyển động"); description: I18n.tr("Hiệu ứng tức thì; dừng quỹ đạo, sóng, đĩa quay, video nền và hiệu ứng của niri")
        StyledSwitch { checked: Theme.reduceMotion; onToggled: Config.set("appearance.reduceMotion", checked) }
    }
    SettingRow {
        icon: "contrast"; title: I18n.tr("Tương phản cao"); description: I18n.tr("Chữ đạt tương phản 7:1 (WCAG AAA), bỏ kính mờ")
        StyledSwitch { checked: Theme.highContrast; onToggled: Config.set("appearance.highContrast", checked) }
    }
    SettingRow {
        icon: "record_voice_over"; title: I18n.tr("Trình đọc màn hình (Orca)")
        description: A11y.orca.installed ? I18n.tr("Đọc to nội dung trên màn hình · Mod+Alt+S") : I18n.tr("Cần gói orca")
        Component.onCompleted: A11y.checkOrca()
        Chip { visible: !A11y.orca.installed && !Software.busy; text: I18n.tr("Cài"); icon: "download"; selected: true; onClicked: Software.installPackages(["orca"]) }
        StyledSwitch { visible: A11y.orca.installed; checked: A11y.orca.running; onToggled: A11y.setOrca(checked) }
    }
    SectionTitle { text: "Kính lúp" }
    MagnifierSection {}
}
