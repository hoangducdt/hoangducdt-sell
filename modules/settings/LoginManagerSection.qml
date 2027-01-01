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
        look: I18n.tr("Áp dụng"),
        previous: I18n.tr("Về bản trước"),
        on: I18n.tr("Bật"), off: I18n.tr("Tắt"), remove: I18n.tr("Gỡ")
    })
    readonly property var icons: ({ install: "download", look: "palette", previous: "history", on: "power", off: "power_off", remove: "delete" })
    onVisibleChanged: if (visible) LoginManager.refresh()

    SectionTitle { text: "Màn đăng nhập" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Giống màn khoá, chuyển người dùng không cần đăng xuất, có màn cứu hộ khi hỏng. Biên dịch trên máy (cần go, gcc, jq).") + "\n" + I18n.tr("Màn khoá dùng chung bố cục này (áp dụng ngay); màn đăng nhập đổi khi bấm Áp dụng (cần xác thực).")
    }
    StyledText {
        visible: !LoginManager.status.on || !LoginManager.status.running
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3tertiary
        text: I18n.tr("Thay SDDM: sau lần đăng nhập đầu tiên bằng màn này, gói SDDM được gỡ khỏi máy. Tắt màn này sau đó thì máy đăng nhập bằng chữ.")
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
    StyledText {
        visible: LoginManager.pending && LoginManager.busy === ""
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3tertiary
        text: I18n.tr("Có thay đổi chưa đưa lên màn đăng nhập (màn khoá đã đổi) — bấm Áp dụng")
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
