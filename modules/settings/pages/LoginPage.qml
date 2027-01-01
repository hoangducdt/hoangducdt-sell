import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."

ColumnLayout {
    id: page
    spacing: Theme.spacing.small
    readonly property var o: LoginTheme.opts

    SettingTabs {
        tabs: [{ label: I18n.tr("Màn đăng nhập"), icon: "login" }, { label: I18n.tr("Tài khoản"), icon: "person" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            LoginManagerSection { Layout.fillWidth: true }
            SettingRow {
                icon: "dashboard_customize"; title: I18n.tr("Widget màn đăng nhập / khoá")
                description: I18n.tr("Mở màn xem trước toàn màn hình: kéo để đổi chỗ, bấm vào widget để chỉnh, thêm widget ở thanh trên")
                Chip { text: I18n.tr("Chỉnh widget"); icon: "edit"; onClicked: ShellState.editLockLayout() }
            }

            SectionTitle { text: "Hình nền đăng nhập" }
            TilePicker {
                tileWidth: 170; previewHeight: 90; translate: false
                value: page.o.background
                options: [{ value: "wallpaper", label: I18n.tr("Hình nền hiện tại") }, { value: "file", label: I18n.tr("Tệp khác") }, { value: "default", label: I18n.tr("Video mặc định") }, { value: "color", label: I18n.tr("Màu theme") }]
                preview: LoginPreview { playing: parent.optPlaying; background: parent.optValue; clock: "none"; width: parent.availWidth; height: parent.availHeight }
                onPicked: v => LoginTheme.set("background", v)
            }
            SettingRow {
                icon: "blur_on"; title: I18n.tr("Màn khoá: nền là ảnh chụp màn hình làm mờ")
                description: I18n.tr("Chụp từng màn ngay trước khi khoá (cần grim); màn đăng nhập vẫn dùng hình nền ở trên")
                CfgSwitch { key: "lockScreen.screenshot"; def: false }
            }
            SettingRow {
                visible: page.o.background === "file"
                icon: "folder_open"; title: I18n.tr("Tệp hình nền"); description: I18n.tr("Đường dẫn ảnh hoặc video (mp4, webm…); được chép cho màn đăng nhập khi áp dụng")
                PathBox { boxWidth: 320; filters: [I18n.tr("Ảnh / video") + " | *.jpg *.jpeg *.png *.webp *.mp4 *.webm *.mkv *.mov"]; text: page.o.file; placeholder: "~/Pictures/login.jpg"; onCommitted: t => LoginTheme.set("file", t.trim().replace(/^~(?=\/|$)/, Paths.home)) }
            }
            SettingRow {
                visible: page.o.background !== "color"
                icon: "contrast"; title: I18n.tr("Làm tối hình nền"); description: I18n.tr("Giúp chữ và khung đăng nhập dễ đọc")
                ValueSlider { from: 0; to: 80; stepSize: 5; suffix: " %"; value: Math.round(page.o.dim * 100); onMoved: v => LoginTheme.set("dim", Math.round(v) / 100) }
            }

            SectionTitle { text: "Nút trên màn hình đăng nhập" }
            SettingRow {
                icon: "desktop_windows"; title: I18n.tr("Chọn phiên")
                StyledSwitch { checked: page.o.buttons.session; onToggled: LoginTheme.setButton("session", checked) }
            }
            SettingRow {
                icon: "keyboard"; title: I18n.tr("Bàn phím ảo")
                description: I18n.tr("Nút mở bàn phím trên màn hình")
                StyledSwitch { checked: page.o.buttons.keyboard; onToggled: LoginTheme.setButton("keyboard", checked) }
            }
            SettingRow {
                icon: "bedtime"; title: I18n.tr("Ngủ")
                StyledSwitch { checked: page.o.buttons.suspend; onToggled: LoginTheme.setButton("suspend", checked) }
            }
            SettingRow {
                icon: "restart_alt"; title: I18n.tr("Khởi động lại")
                StyledSwitch { checked: page.o.buttons.reboot; onToggled: LoginTheme.setButton("reboot", checked) }
            }
            SettingRow {
                icon: "power_settings_new"; title: I18n.tr("Tắt máy")
                StyledSwitch { checked: page.o.buttons.power; onToggled: LoginTheme.setButton("power", checked) }
            }
        }
        AccountSection { Layout.fillWidth: true }
    }
}
