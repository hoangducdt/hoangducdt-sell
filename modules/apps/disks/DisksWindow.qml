import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../../lib/disks.js" as D
import "../../../lib/viewer.js" as V
import "../../../lib/sysinfo.js" as Sys

FloatingWindow {
    id: win
    FocusKeeper {}

    property var snap: null
    property string diskPath: ""
    property string segKey: ""
    property bool shell: false
    property string note: ""
    property bool noteBad: false
    property var saving: null
    property var again: null
    property string image: V.args(k => Quickshell.env(k))[0] || ""
    property real part: -1
    property var bench: null
    signal done()

    readonly property var views: D.visibleViews(snap)
    readonly property var blocks: snap ? snap.blocks : ({})
    readonly property var view: D.viewAt(views, diskPath)
    readonly property var disk: view ? view.block : null
    readonly property var drive: view ? view.drive ?? null : null
    readonly property var seg: D.segmentAt(view, segKey)
    readonly property var outer: seg && seg.blockPath ? blocks[seg.blockPath] ?? null : null
    readonly property var clear: outer && outer.cleartextDevice ? blocks[outer.cleartextDevice] ?? null : null
    readonly property var block: clear && !shell ? clear : outer
    readonly property bool inner: !!block && block === clear
    readonly property bool empty: D.noMedia(disk)
    readonly property bool writable: !!disk && !disk.protected && !disk.readOnly && !empty
    readonly property bool mounted: !!block && (block.mountPoints ?? []).length > 0
    readonly property var job: D.jobPart(snap)
    readonly property bool modal: dialog.open
    readonly property bool busy: tool.running !== ""

    title: I18n.tr("Quản lý ổ đĩa")
    implicitWidth: 1040
    implicitHeight: 700
    minimumSize: Qt.size(640, 440)
    color: Theme.colors.m3surface
    onClosed: done()
    onDiskPathChanged: { bench = null; again = null; }

    function say(text: string, bad: bool): void { note = text; noteBad = bad; }
    function backup(block: var, title: string): void {
        const disk = win.diskPath;
        FilePicker.pick({ title, save: true, start: "~/" + D.shortName(block) + ".img" }, p => {
            if (!p) return;
            win.again = null;
            win.saving = { block, disk, file: p };
            tool.ask("backupImage", block, { file: p });
        });
    }
    function choose(path: string): void { diskPath = path; segKey = ""; shell = false; }
    function create(): void { dialog.show("createPart", disk, view, { offset: seg.offset, room: seg.size, size: String(Math.floor(seg.size / D.MIB)), kind: disk.tableType !== "dos" ? "" : seg.within ? "logical" : "primary" }); }

    DisksHelper {
        id: tool
        onSnapReceived: s => {
            win.snap = s;
            if (dialog.open && dialog.mode !== "newImage" && D.gone(dialog.block, dialog.drive, s)) { dialog.quit(); win.say(I18n.tr("Ổ hoặc phân vùng này không còn nữa, chưa làm gì"), true); }
            if (!win.diskPath && win.view) win.diskPath = win.view.block.path;
            if (win.image && s) { const file = win.image; win.image = ""; tool.ask("loopAttach", null, { file, readOnly: true }); }
        }
        onCanFormatReceived: c => { if (c && c.type === dialog.form.fsType) dialog.can = c; }
        onSmartReceived: (path, info) => { if (dialog.drive && dialog.drive.path === path) dialog.smart = info; }
        onBenchReceived: (path, res) => { win.part = -1; win.bench = { path, res }; }
        onProgressReceived: (op, done, total) => { win.part = total > 0 ? Math.min(1, done / total) : 0; }
        onOpDone: m => {
            win.part = -1;
            win.say(I18n.tr(D.doneText(m)), false);
            if (m.op === "loopAttach" && m.path) win.choose(m.path);
            if (m.op === "smartTest" && dialog.open && dialog.mode === "smart") tool.send(D.request(tool.nextId++, "smartDetail", null, { drivePath: dialog.drive.path }));
        }
        onOpError: (op, code, message) => {
            win.part = -1;
            win.say(I18n.tr(D.errorText(code)) + (code === "failed" && message ? ": " + message : ""), code !== "cancelled");
            win.again = op === "backupImage" && code === "exists" && win.saving.disk === win.diskPath ? win.saving : null;
        }
    }

    RowLayout {
        enabled: !win.modal
        anchors { fill: parent; margins: Theme.padding.normal }
        spacing: Theme.spacing.normal

        StyledRect {
            Layout.preferredWidth: Math.min(280, win.width * 0.36)
            Layout.fillHeight: true
            radius: Theme.rounding.normal
            color: Theme.tint(Theme.colors.m3surfaceContainer)
            ColumnLayout {
                anchors { fill: parent; margins: Theme.padding.small }
                spacing: Theme.spacing.small
                ListView {
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    clip: true
                    spacing: 4
                    model: ScriptModel { values: win.views.map(v => v.block.path) }
                    delegate: StyledRect {
                        id: row
                        required property string modelData
                        readonly property var view: win.views.find(v => v.block.path === modelData) ?? null
                        readonly property bool on: !!win.disk && win.disk.path === modelData
                        width: ListView.view.width
                        height: 60
                        radius: Theme.rounding.small
                        color: on ? Theme.colors.m3secondaryContainer : "transparent"
                        RowLayout {
                            anchors { fill: parent; margins: Theme.padding.normal }
                            spacing: Theme.spacing.normal
                            MaterialIcon { icon: D.diskIcon(row.view); color: Theme.colors.m3onSurfaceVariant }
                            ColumnLayout {
                                Layout.fillWidth: true
                                spacing: 0
                                StyledText { Layout.fillWidth: true; elide: Text.ElideRight; font.weight: Font.Medium; text: D.diskTitle(row.view) }
                                StyledText {
                                    Layout.fillWidth: true; elide: Text.ElideRight; size: "small"; color: Theme.colors.m3onSurfaceVariant
                                    text: row.view ? [D.shortName(row.view.block), Sys.formatBytes(row.view.block.size), row.view.block.protected ? I18n.tr("Hệ thống") : ""].filter(x => x).join(" · ") : ""
                                }
                            }
                        }
                        StateLayer { onActivated: win.choose(row.modelData) }
                    }
                }
                Chip { Layout.fillWidth: true; icon: "album"; text: I18n.tr("Mở ảnh đĩa, chỉ đọc"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn ảnh đĩa"), filters: [I18n.tr("Ảnh đĩa") + " | *.iso *.img *.raw"] }, p => { if (p) tool.ask("loopAttach", null, { file: p, readOnly: true }); }) }
                Chip { Layout.fillWidth: true; icon: "edit"; text: I18n.tr("Mở ảnh đĩa để sửa"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn ảnh đĩa"), filters: [I18n.tr("Ảnh đĩa") + " | *.iso *.img *.raw"] }, p => { if (p) tool.ask("loopAttach", null, { file: p }); }) }
                Chip { Layout.fillWidth: true; icon: "add"; text: I18n.tr("Tạo ảnh đĩa mới"); onClicked: dialog.show("newImage", null, null, { size: "1024" }) }
            }
        }

        ColumnLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: Theme.spacing.normal

            StyledRect {
                visible: tool.failure !== "" || win.note !== "" || win.busy
                Layout.fillWidth: true
                implicitHeight: state.implicitHeight + Theme.padding.small * 2
                radius: Theme.rounding.small
                color: tool.failure !== "" || win.noteBad && !win.busy ? Theme.colors.m3errorContainer : Theme.colors.m3secondaryContainer
                RowLayout {
                    id: state
                    anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; leftMargin: Theme.padding.normal; rightMargin: Theme.padding.small }
                    ColumnLayout {
                        Layout.fillWidth: true
                        StyledText {
                            Layout.fillWidth: true
                            wrapMode: Text.Wrap
                            maximumLineCount: 4
                            elide: Text.ElideRight
                            color: tool.failure !== "" || win.noteBad && !win.busy ? Theme.colors.m3onErrorContainer : Theme.colors.m3onSecondaryContainer
                            text: tool.failure !== "" ? tool.failure : win.busy ? I18n.tr(D.jobText(win.job ? win.job.op : tool.running)) + (bar.at >= 0 ? "  " + Math.round(bar.at * 100) + "%" : "…") : win.note
                        }
                        Rectangle {
                            id: bar
                            readonly property real at: win.job ? win.job.part : win.part
                            visible: win.busy && at >= 0
                            Layout.fillWidth: true
                            implicitHeight: 4
                            radius: 2
                            color: Theme.colors.m3surfaceContainerHighest
                            Rectangle { width: parent.width * Math.max(0, bar.at); height: parent.height; radius: 2; color: Theme.colors.m3primary }
                        }
                    }
                    IconButton { visible: tool.failure !== ""; icon: "refresh"; tooltip: I18n.tr("Thử lại"); onClicked: tool.restart() }
                    IconButton { visible: tool.failure === ""; icon: win.busy ? "stop" : "close"; tooltip: win.busy ? I18n.tr("Huỷ việc đang chạy") : I18n.tr("Đóng"); onClicked: win.busy ? tool.ask("cancel", null, null) : win.note = "" }
                }
            }

            StyledText { visible: win.disk === null && tool.failure === ""; Layout.fillWidth: true; Layout.fillHeight: true; horizontalAlignment: Text.AlignHCenter; verticalAlignment: Text.AlignVCenter; color: Theme.colors.m3onSurfaceVariant; text: win.snap ? I18n.tr("Không thấy ổ nào") : I18n.tr("Đang đọc…") }

            Flickable {
                visible: win.disk !== null
                Layout.fillWidth: true
                Layout.fillHeight: true
                contentHeight: page.implicitHeight
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                ColumnLayout {
                    id: page
                    width: parent.width
                    spacing: Theme.spacing.normal
                    StyledText { Layout.fillWidth: true; elide: Text.ElideRight; size: "larger"; font.weight: Font.Medium; text: D.diskTitle(win.view) }
                    StyledText {
                        Layout.fillWidth: true
                        wrapMode: Text.Wrap
                        color: Theme.colors.m3onSurfaceVariant
                        text: win.disk ? [win.disk.device, Sys.formatBytes(win.disk.size), win.disk.tableType === "dos" ? "MBR" : win.disk.tableType.toUpperCase(), win.drive && win.drive.serial ? I18n.tr("Số máy %1").arg(win.drive.serial) : "",
                            win.drive && win.drive.smart.supported ? I18n.tr(D.healthText(win.drive.smart)) + (win.drive.smart.tempC ? " " + win.drive.smart.tempC + " °C" : "") : "", win.disk.readOnly ? I18n.tr("Chỉ đọc") : ""].filter(x => x).join("  ·  ") : ""
                    }
                    StyledText { visible: !!win.disk && win.disk.protected; Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant; text: { const t = D.protectText(win.disk); return I18n.tr(t[0]).replace("%1", t[1]); } }
                    StyledText { visible: win.empty; Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant; text: I18n.tr("Chưa có đĩa hay thẻ nhớ trong ổ này.") }
                    StyledText { visible: !!win.snap && !!win.snap.rootUnknown && !!win.disk && !win.disk.isLoop; Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3onErrorContainer; text: I18n.tr(D.errorText("noroot")) }
                    StyledText { visible: !!win.drive && win.drive.protected && (win.drive.writeCacheSupported || win.drive.pmSupported || win.drive.apmSupported || win.drive.aamSupported); Layout.fillWidth: true; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant; text: I18n.tr(D.SYSTEM_DRIVE_NOTE) }
                    Flow {
                        Layout.fillWidth: true
                        spacing: 6
                        Chip { visible: win.writable; icon: "cleaning_services"; text: I18n.tr("Định dạng cả ổ"); onClicked: dialog.show("formatDisk", win.disk, win.view, null) }
                        Chip { visible: !!win.drive && win.drive.smart.supported; icon: "health_and_safety"; text: I18n.tr("Sức khoẻ"); onClicked: dialog.show("smart", win.disk, win.view, null) }
                        Chip { visible: !win.empty; icon: "speed"; text: I18n.tr("Đo tốc độ đọc"); onClicked: dialog.show("bench", win.disk, win.view, null) }
                        Chip { visible: win.writable; icon: "speed"; text: I18n.tr("Đo cả ghi"); onClicked: dialog.show("benchWrite", win.disk, win.view, null) }
                        Chip { visible: !win.empty; icon: "save"; text: I18n.tr("Lưu ảnh của ổ"); onClicked: win.backup(win.disk, I18n.tr("Lưu ảnh của ổ")) }
                        ConfirmChip { subject: win.again; visible: win.again !== null; idleIcon: "save"; label: I18n.tr("Ghi đè tệp đã có"); confirmLabel: I18n.tr("Bấm lần nữa để ghi đè"); onConfirmed: { const a = win.again; win.again = null; tool.ask("backupImage", a.block, { file: a.file, replace: true }); } }
                        Chip { visible: win.writable; icon: "restore"; text: I18n.tr("Phục hồi từ ảnh"); onClicked: dialog.show("restore", win.disk, win.view, null) }
                        Chip { visible: !!win.drive && (win.drive.pmSupported || win.drive.apmSupported || win.drive.aamSupported); icon: "bolt"; text: I18n.tr("Tiết kiệm điện"); onClicked: dialog.show("power", win.disk, win.view, null) }
                        Chip { visible: !!win.drive && win.drive.pmSupported && !win.drive.protected; icon: "bedtime"; text: I18n.tr("Cho ngủ ngay"); onClicked: tool.ask("standby", null, { drivePath: win.drive.path }) }
                        Chip { visible: !!win.drive && win.drive.writeCacheSupported; text: I18n.tr("Bộ đệm ghi"); selected: !!win.drive && win.drive.writeCacheEnabled; onClicked: tool.ask("driveConfig", null, { drivePath: win.drive.path, writeCache: !win.drive.writeCacheEnabled }) }
                        Chip { visible: !!win.drive && win.drive.ejectable && !win.drive.protected; icon: "eject"; text: I18n.tr("Đẩy đĩa ra"); onClicked: tool.ask("eject", null, { drivePath: win.drive.path }) }
                        ConfirmChip { subject: win.drive ? win.drive.path : ""; visible: !!win.drive && win.drive.canPowerOff && !win.drive.protected; idleIcon: "power_settings_new"; label: I18n.tr("Tắt để rút ổ"); confirmLabel: I18n.tr("Bấm lần nữa để tắt"); onConfirmed: tool.ask("powerOff", null, { drivePath: win.drive.path }) }
                        Chip { visible: !!win.disk && win.disk.isLoop; icon: "eject"; text: I18n.tr("Đóng ảnh đĩa"); onClicked: tool.ask("loopDetach", win.disk, null) }
                    }
                    DiskMap { Layout.fillWidth: true; segments: win.view ? win.view.segments ?? [] : []; blocks: win.blocks; chosen: D.segmentKey(win.seg); onPicked: key => { win.segKey = key; win.shell = false; } }

                    Row {
                        visible: win.clear !== null
                        spacing: 6
                        Chip { icon: "lock_open"; text: I18n.tr("Bên trong"); selected: !win.shell; onClicked: win.shell = false }
                        Chip { icon: "lock"; text: I18n.tr("Lớp mã hoá"); selected: win.shell; onClicked: win.shell = true }
                    }
                    StyledText {
                        Layout.fillWidth: true
                        wrapMode: Text.Wrap
                        color: Theme.colors.m3onSurfaceVariant
                        text: win.seg && win.seg.kind === "free" ? I18n.tr("Chỗ trống %1").arg(Sys.formatBytes(win.seg.size))
                            : win.block ? [win.block.device, Sys.formatBytes(win.block.size), D.fsName(win.block), win.block.idLabel, win.mounted ? I18n.tr("Đang gắn ở %1").arg(win.block.mountPoints.join(", ")) : win.block.swapActive ? I18n.tr("Đang bật") : "", win.block.idUUID].filter(x => x).join("  ·  ") : ""
                    }
                    Flow {
                        Layout.fillWidth: true
                        spacing: 6
                        Chip { visible: !!win.seg && win.seg.kind === "free" && win.writable; icon: "add"; text: I18n.tr("Tạo phân vùng"); selected: true; onClicked: win.create() }
                        Chip { visible: !!win.block && win.block.hasFilesystem && !win.mounted; icon: "play_arrow"; text: I18n.tr("Gắn"); onClicked: tool.ask("mount", win.block, null) }
                        Chip { visible: win.mounted; icon: "folder_open"; text: I18n.tr("Mở thư mục"); onClicked: Quickshell.execDetached([Quickshell.shellPath("scripts/app.sh"), "files", win.block.mountPoints[0]]) }
                        Chip { visible: win.mounted && !win.block.protected; icon: "stop"; text: I18n.tr("Tháo"); onClicked: tool.ask("unmount", win.block, null) }
                        Chip { visible: !!win.block && win.block.isSwap; icon: "swap_horiz"; text: win.block && win.block.swapActive ? I18n.tr("Tắt swap") : I18n.tr("Bật swap"); onClicked: tool.ask(win.block.swapActive ? "swapStop" : "swapStart", win.block, null) }
                        Chip { visible: !!win.block && win.block.isEncrypted && !win.clear; icon: "lock_open"; text: I18n.tr("Mở khoá"); selected: true; onClicked: dialog.show("unlock", win.block, win.view, null) }
                        Chip { visible: win.clear !== null && !win.outer.protected; icon: "lock"; text: I18n.tr("Khoá lại"); onClicked: tool.ask("lock", win.outer, null) }
                        Chip { visible: !!win.block && win.block.isEncrypted && win.writable; icon: "key"; text: I18n.tr("Đổi mật khẩu"); onClicked: dialog.show("changePass", win.block, win.view, null) }
                        Chip { visible: !!win.block && win.block.isEncrypted && win.writable; text: I18n.tr("Mở khoá lúc khởi động"); selected: !!win.block && win.block.hasCrypttab; onClicked: dialog.show("crypttab", win.block, win.view, null) }
                        Chip { visible: !!win.block && win.block.hasFilesystem && !!win.block.idUUID && win.writable; text: I18n.tr("Gắn lúc khởi động"); selected: !!win.block && win.block.hasFstab; onClicked: dialog.show("fstab", win.block, win.view, { dir: win.block.fstab ? win.block.fstab.dir : D.defaultMount(win.block), options: win.block.fstab ? win.block.fstab.options : D.MOUNT_OPTIONS }) }
                        Chip { visible: !!win.block && win.writable && !win.block.isContainer && (win.block.isPartition || win.block === win.clear || !win.disk.hasTable); icon: "cleaning_services"; text: I18n.tr("Định dạng"); onClicked: dialog.show("formatPart", win.block, win.view, null) }
                        Chip { visible: !!win.block && win.block.isPartition && win.writable && !win.block.isContainer; icon: "edit"; text: I18n.tr("Sửa phân vùng"); onClicked: dialog.show("editPart", win.block, win.view, null) }
                        Chip { visible: !!win.block && win.block.isPartition && win.writable && !win.block.isContainer; icon: "open_in_full"; text: I18n.tr("Đổi cỡ"); onClicked: dialog.show("resizePart", win.block, win.view, { size: String(Math.floor(win.block.size / D.MIB)) }) }
                        Chip { visible: !!win.block && win.block.hasFilesystem && win.writable; icon: "verified"; text: I18n.tr("Kiểm tra lỗi"); onClicked: tool.ask("checkFS", win.block, null) }
                        Chip { visible: !!win.block && win.block.hasFilesystem && win.writable; icon: "build"; text: I18n.tr("Sửa lỗi"); onClicked: tool.ask("repairFS", win.block, null) }
                        Chip { visible: !!win.block && win.block.hasFilesystem && !win.block.isPartition && win.writable; icon: "edit"; text: I18n.tr("Đổi nhãn"); onClicked: dialog.show("label", win.block, win.view, null) }
                        Chip { visible: !!win.block && win.block !== win.disk && !win.block.isContainer; icon: "speed"; text: I18n.tr("Đo tốc độ đọc"); onClicked: dialog.show("bench", win.block, win.view, null) }
                        Chip { visible: !!win.block && win.block !== win.disk && win.writable && !win.block.isContainer; icon: "speed"; text: I18n.tr("Đo cả ghi"); onClicked: dialog.show("benchWrite", win.block, win.view, null) }
                        Chip { visible: win.mounted && win.writable && D.ownable(win.block); icon: "person"; text: I18n.tr("Nhận quyền sở hữu"); onClicked: tool.ask("takeOwnership", win.block, null) }
                        Chip { visible: win.mounted && win.writable && D.ownable(win.block); icon: "group"; text: I18n.tr("Nhận cả tệp bên trong"); onClicked: dialog.show("ownAll", win.block, win.view, null) }
                        Chip { visible: !!win.block && (win.block.isPartition || win.inner); icon: "save"; text: I18n.tr("Lưu ảnh phân vùng"); onClicked: win.backup(win.block, I18n.tr("Lưu ảnh phân vùng")) }
                        Chip { visible: !!win.block && (win.block.isPartition || win.inner) && win.writable && !win.block.isContainer; icon: "restore"; text: I18n.tr("Phục hồi từ ảnh"); onClicked: dialog.show("restore", win.block, win.view, null) }
                        Chip { visible: !!win.outer && win.outer.isPartition && win.writable && (win.shell || !win.clear); icon: "delete"; text: I18n.tr("Xoá phân vùng"); onClicked: dialog.show("deletePart", win.outer, win.view, null) }
                    }

                    ColumnLayout {
                        visible: !!win.bench && !!win.disk && (win.bench.path === win.disk.path || !!win.block && win.bench.path === win.block.path)
                        Layout.fillWidth: true
                        StyledText { Layout.fillWidth: true; wrapMode: Text.Wrap; text: win.bench ? [I18n.tr("Đọc %1 MB/s").arg(win.bench.res.avgReadMBs.toFixed(0)), win.bench.res.avgWriteMBs ? I18n.tr("Ghi %1 MB/s").arg(win.bench.res.avgWriteMBs.toFixed(0)) : "", I18n.tr("Truy cập %1 ms").arg(win.bench.res.accessMs.toFixed(2))].filter(x => x).join("  ·  ") : "" }
                        Item {
                            Layout.fillWidth: true
                            implicitHeight: 90
                            Sparkline { anchors.fill: parent; series: win.bench ? D.benchPoints(win.bench.res, "readMBs") : []; samples: series.length; color: Theme.colors.m3primary }
                            Sparkline { anchors.fill: parent; visible: !!win.bench && !!win.bench.res.avgWriteMBs; series: win.bench ? D.benchPoints(win.bench.res, "writeMBs") : []; samples: series.length; color: Theme.colors.m3tertiary }
                        }
                    }
                }
            }
        }
    }

    Shortcut { sequence: "Escape"; enabled: dialog.open; onActivated: dialog.quit() }
    DisksDialogs { id: dialog; helper: tool; blocks: win.blocks }
}
