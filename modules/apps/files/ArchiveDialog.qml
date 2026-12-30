import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../../lib/filearchive.js" as A
import "../../../lib/fileops.js" as O
import "../../../lib/sysinfo.js" as Sys

Item {
    id: root

    required property var backend
    property bool open: false
    property string archivePath: ""
    property string destDir: ""
    property string secret: ""
    property bool needSecret: false
    property string query: ""
    property var entries: []
    property var picked: ({})
    property string folder: ""
    property string previewEntry: ""
    property string previewText: ""
    property bool previewCut: false
    property string statusText: ""
    property bool failed: false
    property bool renaming: false
    property string renameFrom: ""
    property string conflictOp: ""
    property var adding: []
    property int waiting: 0
    property string note: ""
    property var lifted: []
    property int liftId: 0
    property bool held: false
    property bool carrying: false
    readonly property string openDir: Paths.cacheDir + "/archive-open"
    readonly property bool canEdit: A.editable(archivePath)
    onNeedSecretChanged: if (needSecret) Qt.callLater(pwField.input.forceActiveFocus)
    signal closed()
    signal openAsked(string path)
    signal folderAsked(string path)

    readonly property var shownEntries: query.trim() ? A.found(entries, query) : A.inFolder(entries, folder)
    readonly property var selectedPaths: Object.keys(picked).filter(k => !!picked[k])

    function openArchive(path: string, dir: string): void {
        archivePath = path;
        destDir = dir;
        secret = "";
        pwField.text = "";
        findField.text = "";
        needSecret = false;
        entries = [];
        note = "";
        setDown();
        picked = {};
        folder = "";
        previewEntry = "";
        conflictOp = "";
        renaming = false;
        say("", false);
        open = true;
        reload();
    }
    function say(text: string, bad: bool): void { statusText = text; failed = bad; }
    function ask(make: var): void {
        if (waiting) return;
        waiting = backend.nextId++;
        say("", false);
        backend.send(make(waiting));
    }
    function cancel(): void { if (waiting) backend.send(JSON.stringify({ id: waiting, op: "cancel" })); }
    function close(): void {
        cancel();
        waiting = 0;
        open = false;
        secret = "";
        pwField.text = "";
        previewText = "";
        closed();
    }
    function reload(): void { ask(id => A.listLine(id, archivePath, secret)); }
    function unlock(): void { secret = pwField.text; reload(); }
    function togglePick(p: string): void {
        const next = Object.assign({}, picked);
        next[p] = !next[p];
        picked = next;
    }
    function act(e: var): void {
        if (e.dir) { folder = e.path; findField.text = ""; return; }
        previewEntry = e.path;
        previewText = "";
        previewCut = false;
        ask(id => A.previewLine(id, archivePath, e.path, secret));
    }
    function openEntry(p: string): void { ask(id => A.openLine(id, archivePath, [p], openDir, secret)); }
    function lift(p: string): void {
        if (waiting) return;
        held = true;
        ask(id => { liftId = id; return A.openLine(id, archivePath, A.dragged(p, selectedPaths), openDir, secret); });
    }
    function setDown(): void { carrying = false; held = false; lifted = []; }
    function took(urls: var): void {
        const plan = O.dropPlan(urls, "/", false);
        const src = plan.src.filter(p => p !== archivePath && !lifted.includes(p));
        if (!src.length || !canEdit || needSecret || waiting) return;
        adding = src;
        add("");
    }
    function extractPicked(conflict: string): void {
        conflictOp = "";
        ask(id => A.extractSelectedLine(id, archivePath, selectedPaths, destDir, secret, conflict));
    }
    function deletePicked(): void { ask(id => A.deleteLine(id, archivePath, selectedPaths, secret)); }
    function testArchive(): void { ask(id => A.testLine(id, archivePath, secret)); }
    function addFiles(): void {
        FilePicker.pick({ title: I18n.tr("Chọn tệp thêm vào gói nén"), start: destDir }, p => { if (p) { adding = [p]; add(""); } });
    }
    function add(conflict: string): void {
        conflictOp = "";
        ask(id => A.addLine(id, archivePath, adding, folder, secret, conflict));
    }
    function startRename(p: string): void {
        renameFrom = p;
        renameField.text = p;
        renaming = true;
        renameField.input.forceActiveFocus();
    }
    function commitRename(): void {
        const next = renameField.text.trim();
        renaming = false;
        if (next && next !== renameFrom) ask(id => A.renameLine(id, archivePath, renameFrom, next, secret));
    }
    readonly property var troubles: ({
        password: I18n.tr("Cần mật khẩu đúng để mở gói nén"),
        exists: I18n.tr("Trong gói nén đã có mục cùng tên"),
        format: I18n.tr("Định dạng này không hỗ trợ chỉnh sửa trực tiếp"),
        changed: I18n.tr("Gói nén vừa bị thay đổi từ bên ngoài, mở lại rồi thử tiếp"),
        space: I18n.tr("Không đủ chỗ trống"),
        cancelled: I18n.tr("Đã dừng")
    })
    function hear(m: var): void {
        if (!open || !m || m.id !== waiting) return;
        waiting = 0;
        if (m.ev === "archiveList") {
            needSecret = false;
            entries = m.entries || [];
            note = m.note || "";
            picked = {};
            if (folder && !A.inFolder(entries, folder).length) folder = "";
        } else if (m.ev === "archivePreview") {
            previewText = m.binary ? I18n.tr("Tệp này không phải chữ, bấm Mở để xem bằng ứng dụng") : m.text || "";
            previewCut = m.cut === true;
        } else if (m.ev === "archiveOpened") {
            const at = m.paths || [];
            if (m.id === liftId) { lifted = at; carrying = held; }
            else if (at.length) openAsked(at[0]);
        }
        else if (m.ev === "archiveOk") {
            if (m.op === "archiveTest") say(I18n.tr("Gói nén nguyên vẹn"), false);
            else if (m.op === "archiveExtractSelected") say(I18n.tr("Đã giải nén mục đã chọn"), false);
            else { reload(); say(I18n.tr("Đã cập nhật gói nén"), false); }
        } else if (m.ev === "archiveError") {
            setDown();
            if (m.op === "archiveList" && m.code === "format") { close(); folderAsked(archivePath); return; }
            if (m.code === "password") needSecret = true;
            if (m.code === "exists" && m.op !== "archiveRename") conflictOp = m.op;
            else say(troubles[m.code] || I18n.tr("Gói nén lỗi hoặc không đọc được"), true);
        }
    }

    Connections { target: root.backend; function onFailed(id: int, code: string): void { root.hear({ ev: "archiveError", op: "", id, code }); } }

    visible: open
    anchors.fill: parent
    z: 55

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.36 }
    MouseArea { anchors.fill: parent; onClicked: root.close() }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(760, parent.width - Theme.spacing.large * 2)
        height: Math.min(620, parent.height - Theme.spacing.large * 2)
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        MouseArea { anchors.fill: parent }
        EntryDrop { z: 5; radius: parent.radius; enabled: root.canEdit && !root.needSecret && !root.carrying; onTook: urls => root.took(urls) }

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.small

            RowLayout {
                Layout.fillWidth: true
                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "larger"; font.weight: Font.Medium; text: root.archivePath.split("/").pop() || I18n.tr("Gói nén") }
                Chip { visible: root.waiting > 0; icon: "close"; text: I18n.tr("Dừng"); onClicked: root.cancel() }
                Chip { icon: "verified"; text: I18n.tr("Kiểm tra"); enabled: !root.waiting; onClicked: root.testArchive() }
                Chip { visible: root.canEdit; icon: "add"; text: I18n.tr("Thêm tệp"); enabled: !root.waiting && !root.needSecret; onClicked: root.addFiles() }
                IconButton { icon: "close"; padding: 4; onClicked: root.close() }
            }

            RowLayout {
                visible: root.needSecret
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                DialogField {
                    id: pwField
                    Layout.fillWidth: true
                    hides: true
                    hint: I18n.tr("Nhập mật khẩu gói nén")
                    onAccepted: root.unlock()
                    onEscaped: root.close()
                }
                Chip { text: I18n.tr("Mở khóa"); selected: true; onClicked: root.unlock() }
            }

            RowLayout {
                visible: root.renaming
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                DialogField {
                    id: renameField
                    Layout.fillWidth: true
                    hint: I18n.tr("Tên mới trong gói nén")
                    onAccepted: root.commitRename()
                    onEscaped: root.renaming = false
                }
                Chip { text: I18n.tr("Đổi tên"); selected: true; onClicked: root.commitRename() }
                Chip { text: I18n.tr("Huỷ"); onClicked: root.renaming = false }
            }

            RowLayout {
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                IconButton { visible: root.folder !== "" && root.query === ""; icon: "arrow_upward"; padding: 4; tooltip: I18n.tr("Mở thư mục trên"); onClicked: root.folder = root.folder.split("/").slice(0, -1).join("/") }
                StyledText { visible: root.folder !== "" && root.query === ""; Layout.maximumWidth: 240; elide: Text.ElideMiddle; text: root.folder }
                DialogField {
                    id: findField
                    Layout.fillWidth: true
                    hint: I18n.tr("Tìm tệp trong gói nén…")
                    onTextChanged: root.query = text
                    onEscaped: if (text) text = ""; else root.close()
                }
            }
            RowLayout {
                visible: root.selectedPaths.length > 0
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                Chip { icon: "unarchive"; text: I18n.tr("Giải nén đã chọn"); selected: true; enabled: !root.waiting; onClicked: root.extractPicked("") }
                Chip { visible: root.canEdit && root.selectedPaths.length === 1; icon: "drive_file_rename_outline"; text: I18n.tr("Đổi tên"); enabled: !root.waiting; onClicked: root.startRename(root.selectedPaths[0]) }
                ConfirmChip { visible: root.canEdit; idleIcon: "delete"; label: I18n.tr("Xoá"); confirmLabel: I18n.tr("Bấm lần nữa để xoá khỏi gói nén"); enabled: !root.waiting; onConfirmed: root.deletePicked() }
                Item { Layout.fillWidth: true }
                Chip { text: I18n.tr("Bỏ chọn"); onClicked: root.picked = ({}) }
            }

            RowLayout {
                visible: root.conflictOp !== ""
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                readonly property bool adds: root.conflictOp === "archiveAdd"
                StyledText { Layout.fillWidth: true; elide: Text.ElideRight; size: "small"; color: Theme.colors.m3error; text: parent.adds ? I18n.tr("Trong gói nén đã có mục cùng tên") : I18n.tr("Tệp đích đã tồn tại") }
                Chip { visible: !parent.adds; text: I18n.tr("Bỏ qua"); onClicked: root.extractPicked("skip") }
                Chip { visible: !parent.adds; text: I18n.tr("Đổi tên"); onClicked: root.extractPicked("rename") }
                Chip { text: parent.adds ? I18n.tr("Thay tệp cùng tên trong gói nén") : I18n.tr("Ghi đè"); onClicked: parent.adds ? root.add("overwrite") : root.extractPicked("overwrite") }
                Chip { text: I18n.tr("Huỷ"); onClicked: root.conflictOp = "" }
            }

            StyledText {
                Layout.fillWidth: true
                size: "small"
                color: root.failed ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                text: root.waiting ? I18n.tr("Đang làm việc với gói nén…") : root.statusText || (root.needSecret ? "" : root.entries.length ? I18n.tr("%1 mục").arg(root.shownEntries.length) : I18n.tr("Gói nén trống"))
            }

            Flickable {
                visible: root.note !== "" && root.folder === "" && root.query === ""
                Layout.fillWidth: true
                implicitHeight: Math.min(72, noteText.implicitHeight)
                contentHeight: noteText.implicitHeight
                clip: true
                boundsBehavior: Flickable.StopAtBounds
                StyledText { id: noteText; width: parent.width; wrapMode: Text.Wrap; textFormat: Text.PlainText; size: "small"; text: I18n.tr("Ghi chú trong gói") + ": " + root.note }
            }

            ListView {
                Layout.fillWidth: true
                Layout.fillHeight: true
                clip: true
                spacing: 2
                boundsBehavior: Flickable.StopAtBounds
                model: root.shownEntries
                delegate: StyledRect {
                    id: line
                    required property var modelData
                    readonly property bool chosen: !!root.picked[modelData.path]
                    width: ListView.view.width
                    height: 36
                    radius: Theme.rounding.small
                    color: chosen ? Theme.colors.m3secondaryContainer : "transparent"
                    StateLayer {
                        Drag.dragType: Drag.Automatic
                        Drag.supportedActions: Qt.CopyAction
                        Drag.mimeData: ({ "text/uri-list": O.uriListText(root.lifted) })
                        Drag.active: hand.active && root.carrying
                        Drag.onDragFinished: root.setDown()
                        DragHandler { id: hand; target: null; onActiveChanged: if (active) root.lift(line.modelData.path); else if (!root.carrying) root.held = false }
                        onActivated: root.act(line.modelData)
                    }
                    RowLayout {
                        anchors { fill: parent; leftMargin: 4; rightMargin: 8 }
                        spacing: 8
                        IconButton { icon: line.chosen ? "check_box" : "check_box_outline_blank"; padding: 4; tooltip: line.chosen ? I18n.tr("Bỏ chọn") : I18n.tr("Chọn"); onClicked: root.togglePick(line.modelData.path) }
                        MaterialIcon { icon: line.modelData.dir ? "folder" : line.modelData.encrypted ? "lock" : "description"; font.pixelSize: 18; color: Theme.colors.m3onSurfaceVariant }
                        StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; text: line.modelData.name }
                        StyledText { visible: line.modelData.size > 0; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: Sys.formatBytes(line.modelData.size) }
                        IconButton { visible: !line.modelData.dir; icon: "open_in_new"; padding: 4; tooltip: I18n.tr("Mở"); disabled: root.waiting > 0; onClicked: root.openEntry(line.modelData.path) }
                    }
                }
            }

            StyledRect {
                visible: root.previewEntry !== ""
                Layout.fillWidth: true
                implicitHeight: 140
                radius: Theme.rounding.small
                color: Theme.colors.m3surfaceContainer
                ColumnLayout {
                    anchors.fill: parent; anchors.margins: 8; spacing: 4
                    RowLayout {
                        Layout.fillWidth: true
                        StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "small"; font.weight: Font.DemiBold; text: root.previewEntry }
                        StyledText { visible: root.previewCut; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: I18n.tr("Chỉ hiện phần đầu của tệp") }
                        IconButton { icon: "close"; padding: 4; onClicked: { root.previewEntry = ""; root.previewText = ""; } }
                    }
                    Flickable {
                        Layout.fillWidth: true; Layout.fillHeight: true
                        contentHeight: prevTxt.implicitHeight; clip: true
                        StyledText { id: prevTxt; width: parent.width; wrapMode: Text.WrapAnywhere; size: "small"; font.family: Theme.monoFamily; text: root.previewText }
                    }
                }
            }
        }
    }
}
