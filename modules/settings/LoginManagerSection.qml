import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components

ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    readonly property var labels: ({
        install: LoginManager.state === "absent" ? I18n.tr("Biên dịch và cài") : I18n.tr("Cài bản mới"),
        look: I18n.tr("Đưa giao diện lên"),
        previous: I18n.tr("Về bản trước"),
        on: I18n.tr("Bật"), off: I18n.tr("Tắt"), remove: I18n.tr("Gỡ")
    })
    readonly property var icons: ({ install: "download", look: "palette", previous: "history", on: "power", off: "power_off", remove: "delete" })
    onVisibleChanged: if (visible) LoginManager.refresh()

    SectionTitle { text: "Trình đăng nhập của Sell (thử nghiệm)" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Thay cho SDDM: màn chào giống màn khoá, chuyển người dùng không cần đăng xuất, có màn cứu hộ khi hỏng. Biên dịch trên máy (cần go, gcc, jq). Cài xong chưa đổi gì cho tới khi bấm Bật.")
    }
    SettingRow {
        icon: "login"; title: LoginManager.stateText
        description: LoginManager.message
        Repeater {
            model: LoginManager.actions
            ConfirmChip {
                required property string modelData
                label: sec.labels[modelData]
                idleIcon: sec.icons[modelData]
                confirmLabel: I18n.tr("Bấm lần nữa")
                enabled: LoginManager.busy === ""
                onConfirmed: LoginManager.run(modelData)
            }
        }
    }
    SettingRow {
        visible: LoginManager.status.version > 0
        icon: "person"; title: I18n.tr("Tự đăng nhập khi bật máy")
        description: LoginManager.status.autologin && LoginManager.status.autologin !== Paths.user ? I18n.tr("Đang tự đăng nhập tài khoản %1").arg(LoginManager.status.autologin)
            : I18n.tr("Vào thẳng phiên, không hỏi mật khẩu — ai ngồi vào máy cũng dùng được (màn khoá vẫn hỏi)")
        StyledSwitch {
            checked: LoginManager.status.autologin === Paths.user
            enabled: LoginManager.busy === "" && (LoginManager.status.autologin === "" || LoginManager.status.autologin === Paths.user)
            onToggled: { LoginManager.setAutologin(checked); checked = Qt.binding(() => LoginManager.status.autologin === Paths.user); }
        }
    }
}
