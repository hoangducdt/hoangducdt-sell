import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/account.js" as A

ColumnLayout {
    spacing: Theme.spacing.small
    onVisibleChanged: Account.watching = visible
    Component.onDestruction: Account.watching = false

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
        description: I18n.tr("Dùng cho đăng nhập, màn khoá, sudo; ví khoá mở bằng mật khẩu cũ sẽ hỏi lại lần sau")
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
}
