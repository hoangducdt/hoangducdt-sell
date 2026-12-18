import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/onedrivesell.js" as S

// 6.159.8.1: Sell's own OneDrive (services/OneDriveSell.qml, lib/onedrivesell.js; the daemon: docs/6.159-
// onedrive-daemon.md) — only when `sell-onedrive` is installed: the account, the drive's space, what is moving,
// what failed, a mass deletion waiting for a yes, pause / resume.
ColumnLayout {
    spacing: Theme.spacing.small
    visible: OneDriveSell.installed

    SectionTitle { text: "OneDrive" }
    SettingRow {
        icon: OneDriveSell.info.icon
        title: OneDriveSell.running && OneDriveSell.model.owner ? OneDriveSell.model.owner : "OneDrive"
        description: (OneDriveSell.service === "disabled" && !OneDriveSell.running ? I18n.tr("Đã tắt") : I18n.tr(OneDriveSell.info.label))
            + (OneDriveSell.running && OneDriveSell.model.mount ? " · " + OneDriveSell.model.mount : "")
        Chip { visible: OneDriveSell.running; text: I18n.tr("Mở"); icon: "folder_open"; onClicked: OneDriveSell.openMount() }
        StyledSwitch { // on / off for good (the user service); without one (run by hand) not shown
            visible: OneDriveSell.service !== ""
            checked: OneDriveSell.enabled
            onToggled: OneDriveSell.setEnabled(checked)
        }
    }
    SettingRow {
        icon: "folder"; title: I18n.tr("Thư mục OneDrive")
        description: OneDriveSell.dirProblem ? I18n.tr(OneDriveSell.dirProblem) : I18n.tr("Nơi các tệp OneDrive hiện ra trên máy; chọn một thư mục trống")
        PathBox {
            folder: true; boxWidth: 300; text: OneDriveSell.shownDir; title: I18n.tr("Thư mục OneDrive")
            onCommitted: p => { if (p) OneDriveSell.setMountDir(p); }
        }
    }
    SettingRow {
        visible: OneDriveSell.running && OneDriveSell.model.state !== "need-login"
        icon: OneDriveSell.model.paused ? "play_circle" : "sync"
        title: OneDriveSell.model.paused ? I18n.tr("Đã tạm dừng đồng bộ") : I18n.tr("Đồng bộ")
        description: !OneDriveSell.model.paused ? I18n.tr("Tự đồng bộ khi có thay đổi, ở máy và trên mây")
                   : OneDriveSell.model.pausedUntil ? I18n.tr("Tự tiếp tục lúc %1; thay đổi vẫn được giữ").arg(OneDriveSell.pausedUntilText())
                   : I18n.tr("Thay đổi vẫn được giữ, gửi lên khi tiếp tục")
        Chip { visible: !OneDriveSell.model.paused; text: I18n.tr("Đồng bộ ngay"); icon: "sync"; onClicked: OneDriveSell.syncNow() }
        // pause for 2 / 8 / 24 hours, as OneDrive's own
        Repeater {
            model: OneDriveSell.model.paused ? [] : S.PAUSE_HOURS
            Chip { required property int modelData; text: I18n.tr("Tạm dừng %1 giờ").arg(modelData); icon: "pause"; onClicked: OneDriveSell.pauseFor(modelData) }
        }
        Chip { visible: OneDriveSell.model.paused; text: I18n.tr("Tiếp tục"); icon: "play_arrow"; selected: true; onClicked: OneDriveSell.resume() }
    }
    // speed limits, as OneDrive's own (0 = none; the daemon restarts to take them)
    Repeater {
        model: OneDriveSell.running ? [{ key: "uploadKBps", icon: "upload", title: I18n.tr("Tốc độ tải lên") },
                                       { key: "downloadKBps", icon: "download", title: I18n.tr("Tốc độ tải xuống") }] : []
        SettingRow {
            required property var modelData
            icon: modelData.icon; title: modelData.title
            Segmented {
                options: S.SPEED_MB.map(n => ({ value: String(n * 1024), label: n ? n + " MB/s" : I18n.tr("Không giới hạn") }))
                value: String(OneDriveSell[modelData.key])
                onPicked: v => OneDriveSell.setOption(modelData.key, Number(v))
            }
        }
    }
    // sign-in: Microsoft's page opens in the browser, the code to type there shows here (already copied)
    SettingRow {
        visible: OneDriveSell.running && OneDriveSell.model.state === "need-login" && !OneDriveSell.model.login
        icon: "login"; title: I18n.tr("Đăng nhập Microsoft")
        description: S.loginMessage(OneDriveSell.model.loginResult) ? I18n.tr(S.loginMessage(OneDriveSell.model.loginResult))
                                                                    : I18n.tr("Đăng nhập tài khoản Microsoft để dùng OneDrive")
        Chip { text: I18n.tr("Đăng nhập"); icon: "open_in_new"; selected: true; onClicked: OneDriveSell.login() }
    }
    SettingRow {
        visible: OneDriveSell.running && !!OneDriveSell.model.login
        icon: "password"; title: OneDriveSell.model.login ? OneDriveSell.model.login.code : ""
        description: I18n.tr("Mã đã được sao chép: dán vào trang đăng nhập Microsoft vừa mở, rồi đồng ý cho phép truy cập")
        Chip { text: I18n.tr("Sao chép mã"); icon: "content_copy"; onClicked: OneDriveSell.copyLoginCode() }
        Chip { text: I18n.tr("Mở trang"); icon: "open_in_new"; onClicked: OneDriveSell.openLoginPage() }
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
        description: I18n.tr("%1 mục sẽ bị xoá trên OneDrive, gồm cả nội dung các thư mục. Muốn giữ thì khôi phục chúng rồi bấm Thử lại").arg(OneDriveSell.model.deletesHeld)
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
        icon: "sync_problem"; title: I18n.tr("Chưa đồng bộ được")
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
            text: modelData.path.split("/").pop() + " — " + I18n.tr(S.failedLabel(modelData.kind))
        }
    }
    StyledText {
        visible: OneDriveSell.message !== ""
        Layout.fillWidth: true
        wrapMode: Text.WordWrap
        color: OneDriveSell.messageOk ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3error
        text: OneDriveSell.message
    }

    SettingRow {
        visible: OneDriveSell.running && OneDriveSell.model.state !== "need-login"
        icon: "logout"; title: I18n.tr("Đăng xuất")
        description: I18n.tr("Tệp đã có trên máy vẫn giữ; đăng nhập lại để đồng bộ tiếp")
        Chip { text: I18n.tr("Đăng xuất"); icon: "logout"; onClicked: OneDriveSell.logout() }
    }
}
