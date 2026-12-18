import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/onedrivesell.js" as S

// 6.159.8.1: Sell's own OneDrive (services/OneDriveSell.qml, lib/onedrivesell.js; the daemon: docs/6.159-
// onedrive-daemon.md) — only when `sell-onedrive` is installed: the account, the drive's space, what is moving,
// what failed, a mass deletion waiting for a yes, pause / resume, and the app registration's client ID.
ColumnLayout {
    spacing: Theme.spacing.small
    visible: OneDriveSell.installed

    SectionTitle { text: "OneDrive của Sell (tệp theo yêu cầu)" }
    SettingRow {
        icon: OneDriveSell.info.icon
        title: OneDriveSell.running && OneDriveSell.model.owner ? OneDriveSell.model.owner : I18n.tr("OneDrive của Sell")
        description: I18n.tr(OneDriveSell.info.label)
            + (OneDriveSell.model.error ? " — " + OneDriveSell.model.error : "")
            + (OneDriveSell.running && OneDriveSell.model.mount ? " · " + OneDriveSell.model.mount : "")
            + (OneDriveSell.running ? "" : " — " + I18n.tr("chạy: sell-onedrive mount <thư mục>"))
        Chip { visible: OneDriveSell.running; text: I18n.tr("Mở"); icon: "folder_open"; onClicked: OneDriveSell.openMount() }
        Chip { visible: OneDriveSell.running; text: I18n.tr("Đồng bộ ngay"); icon: "sync"; onClicked: OneDriveSell.syncNow() }
        StyledSwitch {
            visible: OneDriveSell.running
            checked: !OneDriveSell.model.paused
            onToggled: checked ? OneDriveSell.resume() : OneDriveSell.pause()
        }
    }
    SettingRow {
        visible: OneDriveSell.running && OneDriveSell.model.state === "need-login" || !OneDriveSell.running
        icon: "login"; title: I18n.tr("Đăng nhập Microsoft")
        description: I18n.tr("Mở terminal: trang đăng nhập và mã hiện ra, đăng nhập bằng trình duyệt rồi chấp nhận quyền")
        Chip { text: I18n.tr("Đăng nhập"); icon: "open_in_new"; selected: OneDriveSell.model.state === "need-login"; onClicked: OneDriveSell.login() }
    }

    // the drive's space
    SettingRow {
        visible: OneDriveSell.running && OneDriveSell.model.quota.total > 0
        icon: "pie_chart"; title: I18n.tr("Dung lượng OneDrive")
        description: I18n.tr("%1 / %2 đã dùng").arg(S.size(OneDriveSell.model.quota.used)).arg(S.size(OneDriveSell.model.quota.total))
        Rectangle {
            implicitWidth: 180; implicitHeight: 8; radius: 4
            color: Theme.colors.m3secondaryContainer
            Rectangle {
                width: parent.width * OneDriveSell.model.quota.pct; height: parent.height; radius: 4
                color: OneDriveSell.model.quota.pct > 0.9 ? Theme.colors.m3error : Theme.colors.m3primary
            }
        }
    }

    // a mass deletion held back (docs/6.159.5.3)
    SettingRow {
        visible: OneDriveSell.running && OneDriveSell.model.deletesHeld > 0
        icon: "delete_forever"; title: I18n.tr("Xoá hàng loạt đang chờ xác nhận")
        description: I18n.tr("%1 mục sẽ bị xoá trên OneDrive (cả mọi thứ trong thư mục). Không xoá thì khôi phục chúng trong thư mục rồi bấm Thử lại").arg(OneDriveSell.model.deletesHeld)
        Chip { text: I18n.tr("Xoá trên OneDrive"); icon: "delete"; selected: true; onClicked: OneDriveSell.confirmDeletes() }
    }

    // what is moving
    SettingRow {
        visible: OneDriveSell.running && (OneDriveSell.transfers.length > 0 || OneDriveSell.model.queued > 0)
        icon: "swap_vert"; title: I18n.tr("Đang truyền")
        description: I18n.tr("%1 thao tác trong hàng đợi").arg(OneDriveSell.model.queued)
    }
    Repeater {
        model: OneDriveSell.running ? OneDriveSell.transfers.slice(0, 8) : []
        delegate: RowLayout {
            required property var modelData
            Layout.fillWidth: true
            Layout.leftMargin: Theme.spacing.large
            spacing: Theme.spacing.small
            MaterialIcon { icon: modelData.kind === "upload" ? "upload" : "download"; color: Theme.colors.m3onSurfaceVariant }
            StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: modelData.name }
            StyledText { color: Theme.colors.m3onSurfaceVariant; text: S.size(modelData.done) + " / " + S.size(modelData.total) }
            Rectangle {
                implicitWidth: 120; implicitHeight: 6; radius: 3
                color: Theme.colors.m3secondaryContainer
                Rectangle { width: parent.width * modelData.pct; height: parent.height; radius: 3; color: Theme.colors.m3primary }
            }
        }
    }

    // what failed (tried again by itself, later; or now)
    SettingRow {
        visible: OneDriveSell.running && OneDriveSell.model.failed.length > 0
        icon: "sync_problem"; title: I18n.tr("Thao tác lỗi")
        description: I18n.tr("%1 thao tác sẽ tự thử lại sau").arg(OneDriveSell.model.failed.length)
        Chip { text: I18n.tr("Thử lại ngay"); icon: "refresh"; onClicked: OneDriveSell.retry() }
    }
    Repeater {
        model: OneDriveSell.running ? OneDriveSell.model.failed.slice(0, 8) : []
        delegate: StyledText {
            required property var modelData
            Layout.fillWidth: true
            Layout.leftMargin: Theme.spacing.large
            wrapMode: Text.WordWrap
            color: Theme.colors.m3onSurfaceVariant
            text: modelData.path.split("/").pop() + " (" + modelData.kind + "): " + modelData.error
        }
    }
    StyledText {
        visible: OneDriveSell.message !== ""
        Layout.fillWidth: true
        wrapMode: Text.WordWrap
        color: OneDriveSell.messageOk ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3error
        text: OneDriveSell.message
    }

    // the app registration (docs/6.159.1-onedrive-design.md, section 3)
    SettingRow {
        icon: "key"; title: I18n.tr("Client ID của ứng dụng Microsoft")
        description: OneDriveSell.clientId ? I18n.tr("Đã đặt") : I18n.tr("Đăng ký ứng dụng ở portal.azure.com (tài khoản cá nhân, cho phép public client flows) rồi dán Application (client) ID")
        TextBox {
            boxWidth: 300
            text: OneDriveSell.clientId
            placeholder: "00000000-0000-0000-0000-000000000000"
            onCommitted: t => { if (t !== OneDriveSell.clientId && !OneDriveSell.setClientId(t)) { OneDriveSell.messageOk = false; OneDriveSell.message = I18n.tr("Client ID là một GUID (Application (client) ID)"); } }
        }
    }
}
