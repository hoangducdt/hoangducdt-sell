import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."

ColumnLayout {
    spacing: Theme.spacing.small

    SettingTabs {
        tabs: [{ label: I18n.tr("Cập nhật"), icon: "system_update" }, { label: I18n.tr("Phần mềm"), icon: "deployed_code" }, { label: I18n.tr("Firmware"), icon: "memory" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Cập nhật" }
            SettingRow {
                icon: "system_update"; title: I18n.tr("Kiểm tra bản cập nhật gói"); description: I18n.tr("checkupdates (+ paru/yay cho AUR); chấm nhỏ trên nút điều khiển khi có bản mới")
                StyledSwitch { checked: Updates.enabled; onToggled: Config.set("updates.check", checked) }
            }
            SettingRow {
                enabled: Updates.enabled; opacity: enabled ? 1 : 0.4; icon: "schedule"; title: I18n.tr("Kiểm tra mỗi")
                CfgSlider { from: 1; to: 48; stepSize: 1; suffix: I18n.tr(" giờ"); key: "updates.intervalHours"; def: 6 }
            }
            SettingRow {
                enabled: Updates.enabled; opacity: enabled ? 1 : 0.4; icon: "campaign"; title: I18n.tr("Tin Arch trước khi cập nhật")
                description: I18n.tr("Cùng lần kiểm, tải tin từ archlinux.org; hiện các tin từ lần cập nhật trước (có tin cần làm tay)")
                CfgSwitch { key: "updates.news"; def: true }
            }
            SettingRow {
                enabled: Updates.enabled; opacity: enabled ? 1 : 0.4; icon: "terminal"; title: I18n.tr("Cập nhật ngay trong shell")
                description: I18n.tr("Ô Cập nhật cập nhật ngay trong shell (hỏi mật khẩu bằng hộp thoại), tiến trình ở thẻ Phần mềm; tắt thì mở terminal")
                CfgSwitch { key: "updates.inShell"; def: true }
            }
            SettingRow {
                enabled: Updates.enabled && Config.get("updates.inShell", true); opacity: enabled ? 1 : 0.4; icon: "construction"; title: I18n.tr("Cập nhật cả gói AUR trong shell")
                description: I18n.tr("Build không xem PKGBUILD; tắt thì phần AUR làm trong terminal")
                CfgSwitch { key: "updates.aurInShell"; def: false }
            }
            SettingRow {
                icon: "deployed_code"; title: I18n.tr("Tìm cả gói AUR trong trình mở ứng dụng (+)")
                description: I18n.tr("Gửi từ khoá tới aur.archlinux.org; gói AUR cài trong terminal để xem PKGBUILD")
                CfgSwitch { key: "software.searchAur"; def: true }
            }
        }
        SoftwareSection { Layout.fillWidth: true }
        FirmwareSection { Layout.fillWidth: true }
    }
}
