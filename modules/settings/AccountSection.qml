import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/account.js" as A

// 6.157.6: the account in Settings (lib/account.js, services/Account.qml) — the password, the display name,
// the login shell (passwd / chfn / chsh in a terminal: they ask the password), SDDM's automatic login
// (root helper autologin, pkexec).
ColumnLayout {
    id: sec
    spacing: Theme.spacing.small
    onVisibleChanged: Account.watching = visible
    Component.onDestruction: Account.watching = false

    property string msg: ""

    SectionTitle { text: "Tài khoản" }
    StyledText {
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
        text: I18n.tr("Mỗi thay đổi mở một terminal và hỏi mật khẩu hiện tại của bạn.")
    }
    SettingRow {
        icon: "person"; title: Account.me.user
        description: I18n.tr("Tên đăng nhập (không đổi được ở đây)")
    }
    SettingRow {
        icon: "password"; title: I18n.tr("Mật khẩu")
        description: I18n.tr("Dùng cho đăng nhập, màn khoá, sudo; ví khoá (keyring) mở bằng mật khẩu cũ sẽ hỏi lại lần sau")
        Chip { text: I18n.tr("Đổi mật khẩu"); icon: "key"; onClicked: Account.changePassword() }
    }
    SettingRow {
        icon: "badge"; title: I18n.tr("Tên hiển thị")
        description: I18n.tr("Tên đầy đủ hiện ở màn đăng nhập / khoá; không dùng : , =")
        TextBox { id: nameBox; boxWidth: 240; text: Account.me.name; placeholder: Account.me.user }
        Chip {
            text: I18n.tr("Đổi"); icon: "check"
            enabled: A.nameOk(nameBox.text) && nameBox.text.trim() !== Account.me.name
            onClicked: Account.setName(nameBox.text)
        }
    }
    SettingRow {
        icon: "terminal"; title: I18n.tr("Shell đăng nhập")
        description: I18n.tr("Shell khi mở terminal và đăng nhập (đổi có hiệu lực ở lần đăng nhập sau). Đang dùng: %1").arg(Account.me.shell)
        Segmented {
            options: Account.shellList.map(s => ({ value: s.path, label: s.name }))
            value: Account.me.shell
            onPicked: v => { if (v !== Account.me.shell) Account.setShell(v); }
        }
    }

    // ── SDDM's automatic login (only when SDDM is the display manager) ──
    SectionTitle { text: "Tự đăng nhập"; visible: Account.sddm }
    SettingRow {
        visible: Account.sddm
        icon: "login"; title: I18n.tr("Tự đăng nhập khi bật máy")
        description: sec.msg || Account.error || (Account.auto.user && Account.auto.user !== Account.me.user ? I18n.tr("Đang tự đăng nhập tài khoản %1").arg(Account.auto.user)
            : Account.auto.user && !Account.auto.ours ? I18n.tr("Đang bật trong cấu hình SDDM khác (%1) — tắt ở đó").arg(Account.auto.from)
            : I18n.tr("Vào thẳng phiên, không hỏi mật khẩu — ai ngồi vào máy cũng dùng được (màn khoá vẫn hỏi)"))
        StyledSwitch {
            checked: Account.auto.user === Account.me.user
            enabled: !Account.busy && Account.helper && (Account.auto.ours || Account.auto.user === "")
            onToggled: { sec.msg = Account.setAutologin(checked ? (autoSession.value || "-") : ""); checked = Qt.binding(() => Account.auto.user === Account.me.user); }
        }
    }
    SettingRow {
        visible: Account.sddm && Account.sessionList.length > 1
        icon: "desktop_windows"; title: I18n.tr("Phiên tự đăng nhập")
        Segmented {
            id: autoSession
            options: Account.sessionList.map(s => ({ value: s, label: s.replace(/\.desktop$/, "") }))
            value: Account.auto.session || (Account.sessionList.indexOf("niri.desktop") >= 0 ? "niri.desktop" : Account.sessionList[0] ?? "")
            onPicked: v => { value = v; if (Account.auto.ours) sec.msg = Account.setAutologin(v); }
        }
    }
    StyledText {
        visible: Account.sddm && !Account.helper
        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3error
        text: I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh")
    }
}
