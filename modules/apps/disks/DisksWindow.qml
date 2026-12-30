import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/disks.js" as D
import "../../../lib/sysinfo.js" as Sys
import "../../../lib/fstab.js" as Fstab

FloatingWindow {
    id: win

    property var snap: null
    property int selectedDiskIdx: 0
    property int selectedSegIdx: -1
    property string note: ""
    property bool noteError: false
    property real progFrac: -1
    property var benchResult: null
    signal done()

    readonly property var views: snap && Array.isArray(snap.views) ? snap.views : []
    readonly property var activeView: views.length > 0 ? views[Math.max(0, Math.min(selectedDiskIdx, views.length - 1))] : null
    readonly property var activeDrive: activeView ? activeView.drive : null
    readonly property var activeDiskBlock: activeView ? activeView.block : null
    readonly property var activeSeg: activeView && activeView.segments && selectedSegIdx >= 0 && selectedSegIdx < activeView.segments.length ? activeView.segments[selectedSegIdx] : null
    readonly property var activeBlock: activeSeg && activeSeg.kind === "part" && snap && snap.blocks ? snap.blocks[activeSeg.blockPath] : activeDiskBlock

    title: I18n.tr("Quản lý ổ đĩa")
    implicitWidth: 1020
    implicitHeight: 680
    minimumSize: Qt.size(640, 420)
    color: Theme.colors.m3surface

    onClosing: done()

    function say(msg: string, isErr: bool): void {
        note = msg;
        noteError = !!isErr;
    }

    DisksHelper {
        id: diskHelper
        onSnapReceived: s => {
            win.snap = s;
            win.progFrac = -1;
            if (win.activeView && win.activeView.segments && win.selectedSegIdx >= win.activeView.segments.length) win.selectedSegIdx = -1;
        }
        onCanFormatReceived: c => { dialogs.capInfo = c; }
        onSmartReceived: (dp, info) => { dialogs.smartData = info; }
        onBenchReceived: (p, res) => { win.benchResult = res; win.say(I18n.tr("Đo tốc độ hoàn tất"), false); }
        onProgressReceived: (op, d, t) => { win.progFrac = t > 0 ? Math.min(1, d / t) : 0; }
        onOpDone: m => { win.progFrac = -1; win.say(I18n.tr("Hoàn tất"), false); }
        onOpError: (op, code, msg) => {
            win.progFrac = -1;
            win.say(I18n.tr(D.errorKey(code)) + (msg ? ": " + msg : ""), true);
        }
    }

    Process {
        id: fstabProc
        stderr: StdioCollector { id: fstabErr }
        onExited: code => {
            if (code === 0) win.say(I18n.tr("Đã cập nhật gắn lúc khởi động"), false);
            else win.say(fstabErr.text.trim().split("\n").pop() || I18n.tr("Không cập nhật được fstab"), true);
            diskHelper.refresh();
        }
    }

    function toggleFstab(blk: var): void {
        if (!blk || !blk.idUUID || fstabProc.running) return;
        const mp = Fstab.defaultMount({ label: blk.idLabel, uuid: blk.idUUID }, []);
        const argv = blk.hasFstab ? ["pkexec", Fstab.HELPER, "remove", (blk.mountPoints && blk.mountPoints[0]) || mp] : Fstab.addArgv(blk.idUUID, mp, []);
        if (!argv) { say(I18n.tr("Không thể đặt cấu hình gắn tự động cho phân vùng này"), true); return; }
        fstabProc.command = argv;
        fstabProc.running = true;
    }

    RowLayout {
        anchors.fill: parent
        anchors.margins: Theme.padding.normal
        spacing: Theme.spacing.normal

        StyledRect {
            Layout.preferredWidth: 270
            Layout.fillHeight: true
            radius: Theme.rounding.normal
            color: Theme.tint(Theme.colors.m3surfaceContainer)
            ColumnLayout {
                anchors.fill: parent
                anchors.margins: Theme.padding.small
                spacing: Theme.spacing.small
                RowLayout {
                    Layout.fillWidth: true
                    StyledText { Layout.fillWidth: true; text: I18n.tr("Ổ đĩa"); font.weight: Font.DemiBold }
                    IconButton { icon: "refresh"; padding: 4; onClicked: diskHelper.refresh() }
                }
                Chip {
                    Layout.fillWidth: true
                    icon: "album"
                    text: I18n.tr("Gắn ảnh ISO / IMG")
                    onClicked: FilePicker.pick({ title: I18n.tr("Chọn tệp ISO hoặc IMG") }, p => { if (p) diskHelper.send(D.loopAttachLine(diskHelper.nextId++, p, true)); })
                }
                StyledText {
                    visible: !!(win.snap && win.snap.only)
                    Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3tertiary
                    text: I18n.tr("Chế độ giới hạn: ") + (win.snap ? win.snap.only : "")
                }
                ListView {
                    Layout.fillWidth: true; Layout.fillHeight: true; clip: true; spacing: 4
                    model: win.views
                    delegate: StyledRect {
                        id: dRow
                        required property var modelData
                        required property int index
                        width: ListView.view.width
                        height: 58
                        radius: Theme.rounding.small
                        color: win.selectedDiskIdx === index ? Theme.colors.m3secondaryContainer : Theme.tint(Theme.colors.m3surfaceContainerHigh)
                        MouseArea {
                            anchors.fill: parent
                            onClicked: { win.selectedDiskIdx = dRow.index; win.selectedSegIdx = -1; win.benchResult = null; }
                        }
                        ColumnLayout {
                            anchors.fill: parent; anchors.margins: 8; spacing: 2
                            StyledText { Layout.fillWidth: true; elide: Text.ElideRight; font.weight: Font.Medium; text: D.diskTitle(dRow.modelData) }
                            StyledText {
                                Layout.fillWidth: true; elide: Text.ElideRight; size: "small"; color: Theme.colors.m3onSurfaceVariant
                                text: dRow.modelData.block.device + " · " + Sys.formatBytes(dRow.modelData.block.size)
                                      + (dRow.modelData.block.protected ? " · " + I18n.tr("Hệ thống") : "")
                            }
                        }
                    }
                }
            }
        }

        ColumnLayout {
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: Theme.spacing.normal

            StyledRect {
                visible: diskHelper.failure !== "" || win.note !== ""
                Layout.fillWidth: true
                Layout.preferredHeight: noteRow.implicitHeight + 12
                radius: Theme.rounding.small
                color: (diskHelper.failure !== "" || win.noteError) ? Theme.colors.m3errorContainer : Theme.colors.m3secondaryContainer
                RowLayout {
                    id: noteRow
                    anchors.left: parent.left; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
                    anchors.leftMargin: Theme.padding.normal; anchors.rightMargin: Theme.padding.small
                    StyledText {
                        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
                        color: (diskHelper.failure !== "" || win.noteError) ? Theme.colors.m3onErrorContainer : Theme.colors.m3onSecondaryContainer
                        text: diskHelper.failure !== "" ? diskHelper.failure : win.note
                    }
                    IconButton { visible: diskHelper.failure === ""; icon: "close"; padding: 4; onClicked: win.note = "" }
                }
            }

            StyledRect {
                visible: win.activeDiskBlock !== null
                Layout.fillWidth: true
                Layout.preferredHeight: headCol.implicitHeight + Theme.padding.normal * 2
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                ColumnLayout {
                    id: headCol
                    anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
                    anchors.margins: Theme.padding.normal; spacing: 6
                    RowLayout {
                        Layout.fillWidth: true
                        StyledText { Layout.fillWidth: true; size: "larger"; font.weight: Font.Medium; text: D.diskTitle(win.activeView) }
                        StyledText {
                            visible: !!(win.activeDiskBlock && win.activeDiskBlock.protected)
                            size: "small"; color: Theme.colors.m3error
                            text: I18n.tr("Được bảo vệ (%1)").arg(win.activeDiskBlock ? (win.activeDiskBlock.protectReason || "") : "")
                        }
                    }
                    StyledText {
                        Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant
                        text: win.activeDiskBlock
                            ? (win.activeDiskBlock.device
                               + " · " + Sys.formatBytes(win.activeDiskBlock.size)
                               + (win.activeDiskBlock.tableType ? " · " + win.activeDiskBlock.tableType.toUpperCase() : "")
                               + (win.activeDrive && win.activeDrive.smart && win.activeDrive.smart.supported
                                  ? " · " + (win.activeDrive.smart.failing ? I18n.tr("SMART: Cảnh báo") : I18n.tr("SMART: Tốt"))
                                    + (win.activeDrive.smart.tempC ? " (" + win.activeDrive.smart.tempC + " °C)" : "")
                                  : ""))
                            : ""
                    }
                    Flow {
                        Layout.fillWidth: true; spacing: 6
                        Chip {
                            icon: "cleaning_services"; text: I18n.tr("Định dạng ổ")
                            enabled: !!(win.activeDiskBlock && !win.activeDiskBlock.protected)
                            onClicked: dialogs.openMode("formatDisk", win.activeDiskBlock, win.activeDrive, 0, 0)
                        }
                        Chip {
                            visible: !!(win.activeDrive && win.activeDrive.smart && win.activeDrive.smart.supported)
                            icon: "health_and_safety"; text: I18n.tr("SMART")
                            onClicked: dialogs.openMode("smart", win.activeDiskBlock, win.activeDrive, 0, 0)
                        }
                        Chip {
                            icon: "speed"; text: I18n.tr("Đo đọc")
                            onClicked: diskHelper.send(D.benchmarkLine(diskHelper.nextId++, win.activeDiskBlock, false))
                        }
                        Chip {
                            icon: "speed"; text: I18n.tr("Đo đọc & ghi")
                            enabled: !!(win.activeDiskBlock && !win.activeDiskBlock.protected)
                            onClicked: dialogs.openMode("benchWrite", win.activeDiskBlock, win.activeDrive, 0, 0)
                        }
                        Chip {
                            icon: "save"; text: I18n.tr("Tạo ảnh đĩa")
                            onClicked: FilePicker.pick({ title: I18n.tr("Lưu ảnh đĩa .img"), save: true }, p => { if (p) diskHelper.send(D.backupLine(diskHelper.nextId++, win.activeDiskBlock.path, p)); })
                        }
                        Chip {
                            icon: "restore"; text: I18n.tr("Phục hồi ảnh")
                            enabled: !!(win.activeDiskBlock && !win.activeDiskBlock.protected)
                            onClicked: dialogs.openMode("restoreImage", win.activeDiskBlock, win.activeDrive, 0, 0)
                        }
                        ConfirmChip {
                            visible: !!(win.activeDrive && win.activeDrive.canPowerOff && !win.activeDrive.protected)
                            idleIcon: "power_settings_new"
                            label: I18n.tr("Tắt nguồn ổ")
                            confirmLabel: I18n.tr("Bấm lần nữa để tắt nguồn")
                            onConfirmed: diskHelper.send(D.powerOffLine(diskHelper.nextId++, win.activeDrive.path))
                        }
                        Chip {
                            visible: !!(win.activeDiskBlock && win.activeDiskBlock.isLoop)
                            icon: "eject"; text: I18n.tr("Tháo ổ vòng")
                            onClicked: diskHelper.send(D.loopDetachLine(diskHelper.nextId++, win.activeDiskBlock.path))
                        }
                        Chip {
                            visible: !!(win.activeDrive && win.activeDrive.pmSupported)
                            icon: "bedtime"; text: I18n.tr("Ngủ ổ")
                            onClicked: diskHelper.send(D.driveConfigLine(diskHelper.nextId++, win.activeDrive.path, true, null))
                        }
                        Chip {
                            visible: !!(win.activeDrive && win.activeDrive.writeCacheSupported)
                            text: win.activeDrive && win.activeDrive.writeCacheEnabled ? I18n.tr("Tắt bộ đệm ghi") : I18n.tr("Bật bộ đệm ghi")
                            onClicked: diskHelper.send(D.driveConfigLine(diskHelper.nextId++, win.activeDrive.path, false, !(win.activeDrive && win.activeDrive.writeCacheEnabled)))
                        }
                    }
                }
            }

            StyledRect {
                visible: !!(win.activeView && win.activeView.segments && win.activeView.segments.length > 0)
                Layout.fillWidth: true
                Layout.preferredHeight: 74
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                Row {
                    anchors.fill: parent; anchors.margins: 8; spacing: 4
                    Repeater {
                        model: win.activeView ? win.activeView.segments : []
                        StyledRect {
                            id: segBox
                            required property var modelData
                            required property int index
                            height: parent.height
                            width: Math.max(54, (parent.width - Math.max(0, (win.activeView.segments.length - 1) * 4)) * modelData.frac)
                            radius: Theme.rounding.small
                            color: win.selectedSegIdx === index
                                ? Theme.colors.m3primaryContainer
                                : (modelData.kind === "free" ? Theme.colors.m3surfaceContainer : Theme.colors.m3secondaryContainer)
                            MouseArea { anchors.fill: parent; onClicked: win.selectedSegIdx = segBox.index }
                            Column {
                                anchors.centerIn: parent; width: parent.width - 8
                                StyledText {
                                    width: parent.width; horizontalAlignment: Text.AlignHCenter; elide: Text.ElideRight; size: "small"; font.weight: Font.Medium
                                    text: D.segmentLabel(segBox.modelData, win.snap ? win.snap.blocks : null)
                                }
                                StyledText {
                                    width: parent.width; horizontalAlignment: Text.AlignHCenter; elide: Text.ElideRight; size: "small"; color: Theme.colors.m3onSurfaceVariant
                                    text: Sys.formatBytes(segBox.modelData.size)
                                }
                            }
                        }
                    }
                }
            }

            StyledRect {
                visible: win.activeSeg !== null || win.activeBlock !== null
                Layout.fillWidth: true
                Layout.fillHeight: true
                radius: Theme.rounding.normal
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                ColumnLayout {
                    anchors.fill: parent; anchors.margins: Theme.padding.normal; spacing: 8

                    StyledText {
                        font.weight: Font.DemiBold
                        text: win.activeSeg && win.activeSeg.kind === "free"
                            ? (I18n.tr("Khoảng trống chưa phân vùng") + " · " + Sys.formatBytes(win.activeSeg.size))
                            : (win.activeBlock ? (win.activeBlock.device + " · " + Sys.formatBytes(win.activeBlock.size)) : "")
                    }

                    StyledText {
                        visible: !(win.activeSeg && win.activeSeg.kind === "free") && win.activeBlock !== null
                        Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"; color: Theme.colors.m3onSurfaceVariant
                        text: win.activeBlock
                            ? ((win.activeBlock.idType ? I18n.tr("Hệ tệp: ") + win.activeBlock.idType : "")
                               + (win.activeBlock.idLabel ? " · " + I18n.tr("Nhãn: ") + win.activeBlock.idLabel : "")
                               + (win.activeBlock.idUUID ? " · UUID: " + win.activeBlock.idUUID : "")
                               + (win.activeBlock.mountPoints && win.activeBlock.mountPoints.length ? "\n" + I18n.tr("Điểm gắn: ") + win.activeBlock.mountPoints.join(", ") : ""))
                            : ""
                    }

                    Flow {
                        Layout.fillWidth: true; spacing: 6
                        Chip {
                            visible: !!(win.activeSeg && win.activeSeg.kind === "free" && win.activeDiskBlock && !win.activeDiskBlock.protected)
                            icon: "add"; text: I18n.tr("Tạo phân vùng"); selected: true
                            onClicked: dialogs.openMode("createPart", win.activeDiskBlock, win.activeDrive, win.activeSeg.offset, win.activeSeg.size)
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.hasFilesystem && (!win.activeBlock.mountPoints || win.activeBlock.mountPoints.length === 0))
                            icon: "play_arrow"; text: I18n.tr("Gắn")
                            onClicked: diskHelper.send(D.mountLine(diskHelper.nextId++, win.activeBlock.path))
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.hasFilesystem && win.activeBlock.mountPoints && win.activeBlock.mountPoints.length > 0 && !win.activeBlock.protected)
                            icon: "stop"; text: I18n.tr("Tháo")
                            onClicked: diskHelper.send(D.unmountLine(diskHelper.nextId++, win.activeBlock.path))
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.isSwap && !win.activeBlock.swapActive)
                            text: I18n.tr("Bật Swap")
                            onClicked: diskHelper.send(D.swapLine(diskHelper.nextId++, win.activeBlock.path, true))
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.isSwap && win.activeBlock.swapActive && !win.activeBlock.protected)
                            text: I18n.tr("Tắt Swap")
                            onClicked: diskHelper.send(D.swapLine(diskHelper.nextId++, win.activeBlock.path, false))
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.isEncrypted && !win.activeBlock.cleartextDevice)
                            icon: "lock_open"; text: I18n.tr("Mở khoá LUKS")
                            onClicked: dialogs.openMode("unlock", win.activeBlock, win.activeDrive, 0, 0)
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.isEncrypted && win.activeBlock.cleartextDevice && !win.activeBlock.protected)
                            icon: "lock"; text: I18n.tr("Khoá LUKS")
                            onClicked: diskHelper.send(D.lockLine(diskHelper.nextId++, win.activeBlock.path))
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.isEncrypted && !win.activeBlock.protected)
                            icon: "key"; text: I18n.tr("Đổi mật khẩu")
                            onClicked: dialogs.openMode("changePass", win.activeBlock, win.activeDrive, 0, 0)
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.isEncrypted && !win.activeBlock.protected)
                            text: win.activeBlock && win.activeBlock.hasCrypttab ? I18n.tr("Bỏ mở khoá lúc khởi động") : I18n.tr("Mở khoá lúc khởi động")
                            onClicked: diskHelper.send(D.crypttabLine(diskHelper.nextId++, win.activeBlock.path, !(win.activeBlock && win.activeBlock.hasCrypttab)))
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.hasFilesystem && win.activeBlock.idUUID && !win.activeBlock.protected)
                            text: win.activeBlock && win.activeBlock.hasFstab ? I18n.tr("Bỏ gắn lúc khởi động") : I18n.tr("Gắn lúc khởi động")
                            onClicked: win.toggleFstab(win.activeBlock)
                        }
                        Chip {
                            visible: !!(win.activeBlock && !win.activeBlock.protected && !(win.activeSeg && win.activeSeg.kind === "free"))
                            icon: "cleaning_services"; text: I18n.tr("Định dạng")
                            onClicked: dialogs.openMode("formatPart", win.activeBlock, win.activeDrive, 0, 0)
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.isPartition && !win.activeBlock.protected)
                            icon: "edit"; text: I18n.tr("Sửa phân vùng")
                            onClicked: dialogs.openMode("editPart", win.activeBlock, win.activeDrive, 0, 0)
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.isPartition && !win.activeBlock.protected)
                            icon: "open_in_full"; text: I18n.tr("Đổi cỡ")
                            onClicked: dialogs.openMode("resizePart", win.activeBlock, win.activeDrive, 0, 0)
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.hasFilesystem && !win.activeBlock.protected)
                            icon: "verified"; text: I18n.tr("Kiểm tra")
                            onClicked: diskHelper.send(D.checkFsLine(diskHelper.nextId++, win.activeBlock.path))
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.hasFilesystem && !win.activeBlock.protected)
                            icon: "build"; text: I18n.tr("Sửa lỗi")
                            onClicked: diskHelper.send(D.repairFsLine(diskHelper.nextId++, win.activeBlock.path))
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.hasFilesystem && !win.activeBlock.protected)
                            icon: "person"; text: I18n.tr("Nhận quyền sở hữu")
                            onClicked: diskHelper.send(D.takeOwnerLine(diskHelper.nextId++, win.activeBlock.path))
                        }
                        Chip {
                            visible: !!(win.activeBlock && win.activeBlock.isPartition && !win.activeBlock.protected)
                            icon: "delete"; text: I18n.tr("Xoá phân vùng")
                            onClicked: dialogs.openMode("deletePart", win.activeBlock, win.activeDrive, 0, 0)
                        }
                    }

                    StyledRect {
                        visible: win.progFrac >= 0
                        Layout.fillWidth: true; Layout.preferredHeight: 8; radius: 4
                        color: Theme.colors.m3surfaceContainerHighest
                        Rectangle { height: parent.height; radius: 4; width: parent.width * Math.max(0, Math.min(1, win.progFrac)); color: Theme.colors.m3primary }
                    }

                    StyledText {
                        visible: win.benchResult !== null
                        Layout.fillWidth: true; size: "small"; font.family: Theme.monoFamily; color: Theme.colors.m3primary
                        text: win.benchResult
                            ? (I18n.tr("Đọc TB: ") + win.benchResult.avgReadMBs.toFixed(1) + " MB/s"
                               + (win.benchResult.avgWriteMBs ? " · " + I18n.tr("Ghi TB: ") + win.benchResult.avgWriteMBs.toFixed(1) + " MB/s" : "")
                               + " · " + I18n.tr("Truy cập: ") + win.benchResult.accessMs.toFixed(2) + " ms")
                            : ""
                    }

                    Item { Layout.fillHeight: true }
                }
            }
        }
    }

    DisksDialogs {
        id: dialogs
        helper: diskHelper
    }
}
