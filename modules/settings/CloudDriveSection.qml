import QtQuick
import QtQuick.Layouts
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../lib/onedrivesell.js" as S

// 6.159.8.1 / 6.160.5: one of Sell's cloud drives, OneDrive or Google Drive (services/CloudDrive.qml, lib/onedrivesell.js; the daemon: docs/6.159-
// onedrive-daemon.md) — only when `sell-onedrive` is installed: the account, the drive's space, what is moving,
// what failed, a mass deletion waiting for a yes, pause / resume.
ColumnLayout {
    id: odSection
    required property CloudDrive drive
    // the activity list is asked for only while this shows
    Binding { target: odSection.drive; property: "watchActivity"; value: odSection.visible }
    property bool showAll: false
    onShowAllChanged: drive.activityAll = showAll  // (the daemon lists what is shown — P5-6)
    Component.onDestruction: drive.activityAll = false
    // signed in: what acts on the drive shows only then (audit 6.159.10 UX-8)
    readonly property bool signedIn: S.signedIn(drive.running, drive.model.state)
    property string pendingDir: "" // a folder picked while running, waiting for "Move" (UX-6)
    // a backup folder turned on, waiting for "Move" (audit 11 R4#3), and what it holds (null while counted)
    property var pendingBackup: null
    property var pendingStats: null
    // (the count is of the folder asked last: one asked while another counted runs after it — R1-18)
    function countBackup(): void { if (backupCount.running) backupCount.again = true; else backupCount.running = true; }
    Process {
        id: backupCount
        property bool again: false
        command: S.backupCountCommand(odSection.pendingBackup?.local ?? "")
        stdout: StdioCollector {
            onStreamFinished: { const r = S.backupCountOf(text, odSection.pendingBackup?.local ?? ""); if (r) odSection.pendingStats = r; }
        }
        onExited: if (again) { again = false; running = true; }
    }
    spacing: Theme.spacing.small
    visible: drive.installed

    SectionTitle { text: drive.tr("OneDrive") }
    SettingRow {
        icon: drive.info.icon
        title: drive.running && drive.model.owner ? drive.model.owner : drive.name
        description: drive.notRunning ? drive.notRunning.args.reduce((t, a) => t.arg(a), drive.tr(drive.notRunning.label))
            : (drive.service === "disabled" && !drive.running ? I18n.tr("Đã tắt") : I18n.tr(drive.info.label))
            + (drive.running && drive.model.mount ? " · " + drive.model.mount : "")
        Chip { visible: drive.running; text: I18n.tr("Mở"); icon: "folder_open"; onClicked: drive.openMount() }
        Chip { // (Google: a client file of one's own that cannot be used — the project's app is built in, 6.160.0)
            visible: drive.notRunning !== null && drive.startError?.reason === "no-client"
            text: I18n.tr("Chọn tệp"); icon: "upload_file"; selected: true
            onClicked: FilePicker.pick({ title: I18n.tr("Tệp ứng dụng Google"), filters: ["JSON | *.json"], start: "~/Downloads/" }, p => drive.useClient(p))
        }
        Chip { visible: drive.notRunning !== null && drive.startError?.reason !== "moving"; text: I18n.tr("Thử lại"); icon: "refresh"; onClicked: drive.restart() }
        StyledSwitch { // on / off for good (the user service); without one (run by hand) not shown
            visible: drive.service !== ""
            checked: drive.enabled
            onToggled: drive.setEnabled(checked)
        }
    }
    // sign-in: the drive's page opens in the browser; OneDrive's code to type there shows here (already copied)
    SettingRow {
        visible: drive.running && drive.model.state === "need-login" && !drive.model.login
        icon: "login"; title: drive.tr("Đăng nhập Microsoft")
        description: (S.loginMessage(drive.model.loginResult) ? drive.tr(S.loginMessage(drive.model.loginResult))
                                                               : drive.tr("Đăng nhập tài khoản Microsoft để dùng OneDrive"))
                     + (S.loginNote(drive.account) ? ". " + I18n.tr(S.loginNote(drive.account)) : "")
        Chip { text: I18n.tr("Đăng nhập"); icon: "open_in_new"; selected: true; onClicked: drive.login() }
    }
    SettingRow {
        visible: drive.running && !!drive.model.login && drive.model.login.code === ""
        icon: "open_in_browser"; title: I18n.tr("Đang chờ đăng nhập")
        description: I18n.tr("Đồng ý ở trang vừa mở trong trình duyệt; xong thì trang báo và mục này tự cập nhật")
                     + (S.loginNote(drive.account) ? ". " + I18n.tr(S.loginNote(drive.account)) : "")
        Chip { text: I18n.tr("Mở trang"); icon: "open_in_new"; onClicked: drive.openLoginPage() }
        Chip { text: I18n.tr("Huỷ"); icon: "close"; onClicked: drive.cancelLogin() }
    }
    SettingRow {
        visible: drive.running && !!drive.model.login && drive.model.login.code !== ""
        icon: "password"; title: drive.model.login ? drive.model.login.code : ""
        description: drive.tr("Mã đã được sao chép: dán vào trang đăng nhập Microsoft vừa mở, rồi đồng ý cho phép truy cập")
        Chip { text: I18n.tr("Sao chép mã"); icon: "content_copy"; onClicked: drive.copyLoginCode() }
        Chip { text: I18n.tr("Mở trang"); icon: "open_in_new"; onClicked: drive.openLoginPage() }
        Chip { text: I18n.tr("Huỷ"); icon: "close"; onClicked: drive.cancelLogin() }
    }
    // the answer to a command, next to what was pressed (UX-11): here the ones of no row of their own
    CloudDriveMessage { drive: odSection.drive; at: "top" }
    SettingRow {
        icon: "folder"; title: drive.tr("Thư mục OneDrive")
        description: drive.dirProblem ? drive.tr(drive.dirProblem)
            : S.filesLine(drive.model.files).args.reduce((t, a) => t.arg(a), drive.tr(S.filesLine(drive.model.files).text))
        PathBox {
            id: dirBox
            folder: true; boxWidth: 300; text: drive.shownDir; title: drive.tr("Thư mục OneDrive")
            // (while it runs, asked first: the drive goes for a moment — audit 6.159.10 UX-6)
            onCommitted: p => { if (!p || p === drive.shownDir) return; if (drive.running) odSection.pendingDir = p; else drive.setMountDir(p); }
        }
    }
    SettingRow {
        visible: odSection.pendingDir !== ""
        icon: "drive_file_move"; title: drive.tr("Chuyển OneDrive sang %1?").arg(odSection.pendingDir)
        description: drive.tr("Ổ OneDrive đóng trong lúc chuyển; tệp đã tải được chép sang cùng ổ với thư mục mới, có thể mất vài phút. Lưu các tệp đang mở trước")
        Chip { text: I18n.tr("Chuyển"); icon: "check"; selected: true; onClicked: { drive.setMountDir(odSection.pendingDir); odSection.pendingDir = ""; } }
        Chip { text: I18n.tr("Huỷ"); icon: "close"; onClicked: { odSection.pendingDir = ""; dirBox.text = Qt.binding(() => drive.shownDir); } }
    }
    SettingRow {
        visible: drive.running && drive.model.state !== "need-login"
        icon: drive.model.paused ? "play_circle" : "sync"
        title: drive.model.paused ? I18n.tr("Đã tạm dừng đồng bộ") : I18n.tr("Đồng bộ")
        description: !drive.model.paused ? I18n.tr("Tự đồng bộ khi có thay đổi, ở máy và trên mây")
                   : S.AUTO_LABEL[drive.autoPaused] ? I18n.tr(S.AUTO_LABEL[drive.autoPaused])
                   : drive.model.pausedUntil ? I18n.tr("Tự tiếp tục lúc %1; thay đổi vẫn được giữ").arg(drive.pausedUntilText())
                   : I18n.tr("Thay đổi vẫn được giữ, gửi lên khi tiếp tục")
        Chip { visible: !drive.model.paused; text: I18n.tr("Đồng bộ ngay"); icon: "sync"; onClicked: drive.syncNow() }
        // pause for 2 / 8 / 24 hours, as OneDrive's own
        Repeater {
            model: drive.model.paused ? [] : S.PAUSE_HOURS
            Chip { required property int modelData; text: I18n.tr("Tạm dừng %1 giờ").arg(modelData); icon: "pause"; onClicked: drive.pauseFor(modelData) }
        }
        Chip { visible: drive.model.paused; text: I18n.tr("Tiếp tục"); icon: "play_arrow"; selected: true; onClicked: drive.resume() }
    }
    // folder backup (6.159.11.8), as OneDrive's own: each folder on / off; a move shows how far it is
    SettingRow {
        visible: odSection.signedIn && drive.backup.length > 0
        icon: "drive_folder_upload"; title: I18n.tr("Sao lưu thư mục")
        description: drive.tr("Tệp được chuyển vào OneDrive, ứng dụng lưu thẳng vào đó; tắt thì tệp vẫn ở OneDrive")
    }
    Repeater {
        model: odSection.signedIn ? drive.backup : []
        SettingRow {
            required property var modelData
            Layout.leftMargin: Theme.spacing.large
            icon: modelData.key === "DESKTOP" ? "desktop_windows" : modelData.key === "DOCUMENTS" ? "description" : "image"
            title: I18n.tr(modelData.label)
            readonly property var line: S.backupLine(modelData)
            description: line.args.reduce((t, a) => t.arg(a), drive.tr(line.text))
            StyledSwitch {
                enabled: !modelData.moving && (modelData.on || (modelData.local !== "" && !modelData.problem))
                checked: modelData.on || !!modelData.moving
                // (the daemon's answer decides: the binding back, so a start that fails shows off — UX-1)
                // (turning one on asks first — tens of GB, the XDG folder changed: audit 11 R4#3)
                onToggled: {
                    const act = S.backupToggle(modelData, checked);
                    if (act === "ask") { odSection.pendingStats = null; odSection.pendingBackup = modelData; odSection.countBackup(); }
                    else drive.backupSet(modelData.key, act === "start");
                    checked = Qt.binding(() => modelData.on || !!modelData.moving);
                }
            }
        }
    }
    SettingRow {
        visible: odSection.pendingBackup !== null
        Layout.leftMargin: Theme.spacing.large
        icon: "drive_file_move"; title: drive.tr("Chuyển %1 vào OneDrive?").arg(I18n.tr(odSection.pendingBackup?.label ?? ""))
        description: (odSection.pendingStats?.failed ? I18n.tr("Không đếm được tệp trong thư mục này")
                      : odSection.pendingStats ? I18n.tr("%1 tệp, %2").arg(odSection.pendingStats.files).arg(S.size(odSection.pendingStats.bytes)) : I18n.tr("Đang đếm tệp…"))
            + " · " + drive.tr("ứng dụng sẽ lưu thẳng vào OneDrive; tắt sau đó thì tệp vẫn ở OneDrive, không tự quay về")
        Chip { text: I18n.tr("Chuyển"); icon: "check"; selected: true; onClicked: { drive.backupSet(odSection.pendingBackup.key, true); odSection.pendingBackup = null; } }
        Chip { text: I18n.tr("Huỷ"); icon: "close"; onClicked: odSection.pendingBackup = null }
    }
    CloudDriveMessage { drive: odSection.drive; at: "backup" }
    // pause by itself on a metered network / in battery saver (6.159.11.9), as OneDrive's own (both on)
    // (each only where it can happen: NetworkManager there, a battery in the machine — audit 6.159.10 R3-7)
    SettingRow {
        visible: odSection.signedIn && Network.nmAvailable
        icon: "signal_cellular_alt"; title: I18n.tr("Tạm dừng khi dùng mạng tính phí")
        description: I18n.tr("Tự tiếp tục khi hết. Bấm Tiếp tục để vẫn đồng bộ")
        CfgSwitch { key: drive.spec.cfg + ".pauseMetered"; def: true }
    }
    SettingRow {
        visible: odSection.signedIn && Battery.present
        icon: "battery_saver"; title: I18n.tr("Tạm dừng khi tiết kiệm pin")
        description: I18n.tr("Tự tiếp tục khi hết. Bấm Tiếp tục để vẫn đồng bộ")
        CfgSwitch { key: drive.spec.cfg + ".pauseSaver"; def: true }
    }
    // speed limits, as OneDrive's own (0 = none; the daemon restarts to take them)
    Repeater {
        model: odSection.signedIn ? [{ key: "uploadKBps", icon: "upload", title: I18n.tr("Tốc độ tải lên") },
                                       { key: "downloadKBps", icon: "download", title: I18n.tr("Tốc độ tải xuống") }] : []
        SettingRow {
            required property var modelData
            icon: modelData.icon; title: modelData.title
            Segmented {
                options: S.SPEED_MB.map(n => ({ value: String(n * 1024), label: n ? n + " MB/s" : I18n.tr("Không giới hạn") }))
                value: String(drive[modelData.key])
                onPicked: v => drive.setOption(modelData.key, Number(v))
            }
        }
    }
    // how much the files kept here may take; how long the copy of a file deleted elsewhere stays (UX-18)
    SettingRow {
        visible: odSection.signedIn
        icon: "storage"; title: I18n.tr("Dung lượng tệp trên máy")
        description: I18n.tr("Quá mức này, tệp lâu không mở được giải phóng. Tệp luôn giữ trên máy không tính vào đây")
        Segmented {
            options: S.CACHE_GB.map(n => ({ value: String(n), label: n + " GB" }))
            value: String(drive.cacheLimitGB)
            onPicked: v => drive.setOption("cacheLimitGB", Number(v))
        }
    }
    SettingRow {
        visible: odSection.signedIn
        icon: "auto_delete"; title: I18n.tr("Giữ bản của tệp bị xoá ở nơi khác")
        description: drive.tr("Bản trên máy này của tệp bị xoá trên OneDrive từ máy khác")
        Segmented {
            options: S.KEEP_DAYS.map(n => ({ value: String(n), label: n === 1 ? I18n.tr("1 ngày") : I18n.tr("%1 ngày").arg(n) }))
            value: String(drive.keepDeletedDays)
            onPicked: v => drive.setOption("keepDeletedDays", Number(v))
        }
    }
    // the drive's space
    SettingRow {
        visible: drive.running && drive.model.quota.total > 0
        icon: "pie_chart"; title: I18n.tr(S.quotaTitle(drive.account))
        description: I18n.tr("%1 / %2 đã dùng").arg(S.size(drive.model.quota.used)).arg(S.size(drive.model.quota.total))
        Rectangle {
            implicitWidth: 180; implicitHeight: 8; radius: 4
            color: Theme.colors.m3secondaryContainer
            Rectangle {
                width: parent.width * drive.model.quota.pct; height: parent.height; radius: 4
                Behavior on width { Anim { kind: "effects" } }
                color: drive.model.quota.pct > 0.9 ? Theme.colors.m3error : Theme.colors.m3primary
            }
        }
    }

    // signed in with another account: what was done with the old one's data (audit 6.159.10 F-R2-04)
    SettingRow {
        visible: drive.running && drive.model.accountChange !== null
        icon: "switch_account"; title: drive.tr("Đã đổi tài khoản OneDrive")
        description: (drive.model.accountChange ? drive.model.accountChange.lines : [])
            .map(l => l.args.reduce((t, a, i) => t.arg(a), drive.tr(l.text))).join(" · ")
        Chip { visible: !!drive.model.accountChange && drive.model.accountChange.unsent !== ""
               text: I18n.tr("Mở thư mục"); icon: "folder_open"
               onClicked: Qt.openUrlExternally("file://" + drive.model.accountChange.unsent) }
        Chip { text: I18n.tr("Đã hiểu"); icon: "check"; onClicked: { drive.send("accountChangeSeen", ""); drive.refresh(); } }
    }

    // a mass deletion held back (docs/6.159.5.3)
    SettingRow {
        visible: drive.running && drive.model.deletesHeld > 0
        icon: "delete_forever"; title: I18n.tr("Xoá hàng loạt đang chờ xác nhận")
        description: drive.tr("%1 mục đã xoá trên máy sẽ bị xoá cả trên OneDrive, gồm nội dung các thư mục. Giữ lại thì chúng hiện lại trên máy").arg(drive.model.deletesHeld)
        // (both choices, as the tray and the notice — audit 6.159.10 UX-2: only "delete" was there)
        Chip { text: I18n.tr("Giữ lại"); icon: "restore"; onClicked: drive.keepDeletes() }
        Chip { text: drive.tr("Xoá trên OneDrive"); icon: "delete"; selected: true; onClicked: drive.confirmDeletes(0) }
    }
    CloudDriveMessage { drive: odSection.drive; at: "deletes" }

    // what is moving
    SettingRow {
        visible: drive.running && (drive.transfers.length > 0 || drive.model.queued > 0)
        icon: "swap_vert"; title: I18n.tr("Đang truyền")
        description: I18n.tr("%1 thao tác trong hàng đợi").arg(drive.model.queued)
        // the round as one steady bar (done / all), as OneDrive's own
        StyledText {
            visible: (drive.model.batch?.total ?? 0) > 1
            color: Theme.colors.m3onSurfaceVariant
            text: (drive.model.batch?.done ?? 0) + " / " + (drive.model.batch?.total ?? 0)
        }
        Rectangle {
            visible: (drive.model.batch?.total ?? 0) > 1
            implicitWidth: 180; implicitHeight: 8; radius: 4
            color: Theme.colors.m3secondaryContainer
            Rectangle {
                width: parent.width * ((drive.model.batch?.total ?? 0) > 0 ? drive.model.batch.done / drive.model.batch.total : 0)
                height: parent.height; radius: 4; color: Theme.colors.m3primary
                Behavior on width { Anim { kind: "effects" } }
            }
        }
    }
    // (kept in place by path: a bar then moves smoothly instead of being rebuilt on each update — 6.159.11)
    KeyedListModel { id: transferModel }
    readonly property var transferRows: (drive.running ? drive.transfers.slice(0, odSection.showAll ? 100 : 10) : [])
        .map(t => ({ key: t.path, label: t.name, kind: String(t.kind), done: Number(t.done) || 0, total: Number(t.total) || 0, pct: Number(t.pct) || 0 }))
    onTransferRowsChanged: transferModel.sync(transferRows)
    Component.onCompleted: transferModel.sync(transferRows)
    Repeater {
        model: transferModel
        delegate: RowLayout {
            id: tRow
            required property string label
            required property string kind
            required property real done
            required property real total
            required property real pct
            Layout.fillWidth: true
            Layout.leftMargin: Theme.spacing.large
            spacing: Theme.spacing.small
            MaterialIcon { icon: tRow.kind === "upload" ? "upload" : "download"; color: Theme.colors.m3onSurfaceVariant }
            StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: tRow.label }
            StyledText { color: Theme.colors.m3onSurfaceVariant; text: S.size(tRow.done) + " / " + S.size(tRow.total) }
            Rectangle {
                implicitWidth: 120; implicitHeight: 6; radius: 3
                color: Theme.colors.m3secondaryContainer
                Rectangle {
                    width: parent.width * tRow.pct; height: parent.height; radius: 3; color: Theme.colors.m3primary
                    Behavior on width { Anim { kind: "effects" } }
                }
            }
        }
    }

    // the whole list, as OneDrive's own activity: what waits, what finished lately (10 each, or all)
    SettingRow {
        visible: drive.running && (drive.activity.waiting > 0 || drive.activity.recent.length > 0)
        icon: "list"; title: I18n.tr("Hoạt động")
        readonly property var line: S.activityLine(drive.model, drive.activity)
        description: line.args.reduce((t, a) => t.arg(a), I18n.tr(line.text))
        Chip {
            text: odSection.showAll ? I18n.tr("Thu gọn") : I18n.tr("Xem tất cả")
            icon: odSection.showAll ? "unfold_less" : "unfold_more"
            onClicked: odSection.showAll = !odSection.showAll
        }
    }
    // (a fixed box — 10 rows, or 20 scrolling with View all — kept while anything waits: what is below
    // does not jump as the list empties)
    ListView {
        id: pendingList
        visible: drive.running && drive.activity.waiting > 0
        Layout.fillWidth: true
        Layout.leftMargin: Theme.spacing.large
        readonly property int rowH: 28
        Layout.preferredHeight: (odSection.showAll ? 20 : 10) * rowH
        clip: true
        interactive: odSection.showAll
        boundsBehavior: Flickable.StopAtBounds
        model: drive.running ? drive.activity.pending.slice(0, odSection.showAll ? 500 : 10) : []
        delegate: RowLayout {
            required property var modelData
            width: ListView.view.width
            height: pendingList.rowH
            spacing: Theme.spacing.small
            MaterialIcon { icon: modelData.failed ? "sync_problem" : "schedule"; color: modelData.failed ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant }
            StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: modelData.name; textFormat: Text.PlainText }
            StyledText { color: Theme.colors.m3onSurfaceVariant; size: "small"; text: (modelData.size > 0 && modelData.kind !== "delete" ? S.size(modelData.size) + " · " : "") + (S.KIND_LABEL[modelData.kind] ? I18n.tr(S.KIND_LABEL[modelData.kind]) : I18n.tr("Đồng bộ")) }
        }
    }
    StyledText {
        visible: pendingList.visible // (its line kept while the list shows, empty when all are listed: no jump)
        opacity: drive.activity.waiting > (odSection.showAll ? drive.activity.pending.length : Math.min(10, drive.activity.pending.length)) ? 1 : 0
        Layout.leftMargin: Theme.spacing.large
        color: Theme.colors.m3onSurfaceVariant; size: "small"
        text: I18n.tr("và %1 thao tác khác").arg(drive.activity.waiting - (odSection.showAll ? drive.activity.pending.length : Math.min(10, drive.activity.pending.length)))
    }
    StyledText {
        visible: drive.running && drive.activity.recent.length > 0
        Layout.leftMargin: Theme.spacing.large; Layout.topMargin: Theme.spacing.small
        color: Theme.colors.m3onSurfaceVariant; size: "small"; font.weight: Font.DemiBold
        text: I18n.tr("Vừa xong")
    }
    Repeater {
        model: drive.running ? drive.activity.recent.slice(0, odSection.showAll ? 100 : 10) : []
        delegate: RowLayout {
            required property var modelData
            Layout.fillWidth: true
            Layout.leftMargin: Theme.spacing.large
            spacing: Theme.spacing.small
            MaterialIcon { icon: modelData.kind === "download" ? "download_done" : "cloud_done"; color: Theme.colors.m3primary }
            StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: modelData.name; textFormat: Text.PlainText }
            StyledText { color: Theme.colors.m3onSurfaceVariant; size: "small"; text: S.size(modelData.size) + " · " + Qt.formatDateTime(new Date(modelData.at), S.stampFormat(modelData.at, Date.now(), I18n.lang)) }
        }
    }

    // recently deleted (here or elsewhere), as OneDrive's recycle bin: each brought back where it was
    SettingRow {
        visible: drive.running && drive.deleted.length > 0
        icon: "delete"; title: I18n.tr("Đã xoá gần đây")
        description: drive.tr("Còn trong thùng rác OneDrive 30 ngày; khôi phục về đúng chỗ cũ. Bản trên máy này của tệp bị xoá ở nơi khác giữ %1 ngày rồi tự xoá").arg(Number(drive.keepDeletedDays.toFixed(1)))
    }
    Repeater {
        model: drive.running ? drive.deleted.slice(0, odSection.showAll ? 200 : 5) : []
        delegate: RowLayout {
            required property var modelData
            Layout.fillWidth: true
            Layout.leftMargin: Theme.spacing.large
            spacing: Theme.spacing.small
            MaterialIcon { icon: modelData.isDir ? "folder" : "draft"; color: Theme.colors.m3onSurfaceVariant }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 0
                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: modelData.name; textFormat: Text.PlainText }
                StyledText {
                    Layout.fillWidth: true; elide: Text.ElideMiddle; textFormat: Text.PlainText
                    color: Theme.colors.m3onSurfaceVariant; size: "small"
                    text: (modelData.folder || drive.name) + " · " + Qt.formatDateTime(new Date(modelData.at), S.stampFormat(modelData.at, Date.now(), I18n.lang))
                }
            }
            Chip { text: I18n.tr("Khôi phục"); icon: "restore"; onClicked: drive.undelete(modelData.item) }
        }
    }
    CloudDriveMessage { drive: odSection.drive; at: "deleted" }

    // what failed (tried again by itself, later; or now)
    SettingRow {
        visible: drive.running && drive.model.failed.length > 0
        icon: "sync_problem"; title: I18n.tr("Chưa đồng bộ được")
        description: I18n.tr("%1 thao tác sẽ tự thử lại sau").arg(drive.model.failed.length)
        Chip { text: I18n.tr("Thử lại ngay"); icon: "refresh"; onClicked: drive.retry() }
    }
    Repeater {
        model: drive.running ? drive.model.failed.slice(0, 8) : []
        delegate: StyledText {
            required property var modelData
            Layout.fillWidth: true
            Layout.leftMargin: Theme.spacing.large
            wrapMode: Text.WordWrap
            color: Theme.colors.m3onSurfaceVariant
            text: S.shownName(modelData.path.split("/").pop()) + " — " + I18n.tr(S.failedLabel(modelData.kind))
        }
    }
    CloudDriveMessage { drive: odSection.drive; at: "failed" }

    SettingRow {
        visible: drive.running && drive.model.state !== "need-login"
        icon: "logout"; title: I18n.tr("Đăng xuất")
        description: I18n.tr("Tệp đã có trên máy vẫn giữ; đăng nhập lại để đồng bộ tiếp")
        Chip { text: I18n.tr("Đăng xuất"); icon: "logout"; onClicked: drive.logout() }
    }
}
