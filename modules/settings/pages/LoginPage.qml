import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import ".."

// Login screen: the account (6.157.6, its own tab) and the SDDM theme "hoangducdt" (sddm/hoangducdt) — options, preview, install.
ColumnLayout {
    id: page
    spacing: Theme.spacing.small
    readonly property var o: LoginTheme.opts

    Component.onCompleted: LoginTheme.refresh()

    // 6.157.6: the login screen and the account, as tabs
    SettingTabs {
        tabs: [{ label: I18n.tr("Màn đăng nhập"), icon: "login" }, { label: I18n.tr("Tài khoản"), icon: "person" }]
        ColumnLayout {
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            SectionTitle { text: "Màn hình đăng nhập (SDDM)" }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                text: I18n.tr("Theme đăng nhập theo màu, phông chữ và ngôn ngữ của shell. Chỉnh xong bấm Áp dụng (cần xác thực); các theme khác không bị đụng tới.") + " " + I18n.tr("Màn khoá dùng chung bố cục này (áp dụng ngay).")
                    + "\n" + I18n.tr("Đang dùng: ") + (LoginTheme.current || I18n.tr("mặc định của SDDM"))
            }
            // the widget layout, shared with the lock screen: edited full screen, over the lock preview
            SettingRow {
                icon: "dashboard_customize"; title: I18n.tr("Widget màn đăng nhập / khoá")
                description: I18n.tr("Mở màn xem trước toàn màn hình: kéo để đổi chỗ, bấm vào widget để chỉnh, thêm widget ở thanh trên")
                Chip { text: I18n.tr("Chỉnh widget"); icon: "edit"; onClicked: ShellState.editLockLayout() }
            }
            // the login screen itself: one row, one main action
            SettingRow {
                icon: "login"; title: I18n.tr("Đưa lên màn đăng nhập"); description: I18n.tr("Cần nhập mật khẩu; các theme khác không bị đụng tới")
                Chip { visible: LoginTheme.ours || LoginTheme.installed; text: I18n.tr("Trả về theme cũ"); icon: "undo"; enabled: !LoginTheme.busy; onClicked: LoginTheme.restore() }
                Chip { text: I18n.tr("Xem trước"); icon: "visibility"; enabled: !LoginTheme.busy; onClicked: LoginTheme.preview() }
                Chip { text: I18n.tr("Áp dụng"); icon: "check"; selected: true; enabled: !LoginTheme.busy; onClicked: LoginTheme.apply() }
            }
            // widgets, colours, font… changed since the last Apply: the lock screen already shows them, the login screen not yet
            StyledText {
                visible: LoginTheme.pending && !LoginTheme.busy
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3tertiary
                text: I18n.tr("Có thay đổi chưa đưa lên màn đăng nhập (màn khoá đã đổi) — bấm Áp dụng")
            }
            StyledText { visible: LoginTheme.message !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; text: LoginTheme.message; size: "small"; color: LoginTheme.messageOk ? Theme.colors.m3primary : Theme.colors.m3error }

            SectionTitle { text: "Hình nền đăng nhập" }
            TilePicker {
                tileWidth: 170; previewHeight: 90; translate: false
                value: page.o.background
                options: [{ value: "wallpaper", label: I18n.tr("Hình nền hiện tại") }, { value: "file", label: I18n.tr("Tệp khác") }, { value: "default", label: I18n.tr("Mặc định của theme") }, { value: "color", label: I18n.tr("Màu theme") }]
                preview: LoginPreview { background: parent.optValue; clock: "none"; width: parent.availWidth; height: parent.availHeight }
                onPicked: v => LoginTheme.set("background", v)
            }
            // 6.89: the lock screen only (the login screen has no screen to shoot)
            SettingRow {
                icon: "blur_on"; title: I18n.tr("Màn khoá: nền là ảnh chụp màn hình làm mờ")
                description: I18n.tr("Chụp từng màn ngay trước khi khoá (cần grim); màn đăng nhập vẫn dùng hình nền ở trên")
                CfgSwitch { key: "lockScreen.screenshot"; def: false }
            }
            SettingRow {
                visible: page.o.background === "file"
                icon: "folder_open"; title: I18n.tr("Tệp hình nền"); description: I18n.tr("Đường dẫn ảnh hoặc video (mp4, webm…); được chép vào thư mục theme khi áp dụng")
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
                description: LoginTheme.vkbAvailable ? I18n.tr("Bàn phím trên màn hình (Qt Virtual Keyboard)") : I18n.tr("Cần cài gói qt6-virtualkeyboard")
                StyledSwitch { checked: page.o.buttons.keyboard; enabled: LoginTheme.vkbAvailable || checked; onToggled: LoginTheme.setButton("keyboard", checked) }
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
