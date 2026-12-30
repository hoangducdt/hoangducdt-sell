import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../../lib/filearchive.js" as A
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
    property string previewEntry: ""
    property string previewText: ""
    property string statusText: ""
    property bool renaming: false
    property string renameFrom: ""
    property bool conflictPending: false
    signal closed()

    readonly property var shownEntries: {
        const q = query.trim().toLowerCase();
        return q ? entries.filter(e => e.path.toLowerCase().includes(q)) : entries;
    }
    readonly property var selectedPaths: Object.keys(picked).filter(k => !!picked[k])

    function openArchive(path: string, dir: string): void {
        archivePath = path;
        destDir = dir;
        secret = "";
        needSecret = false;
        query = "";
        entries = [];
        picked = {};
        previewEntry = "";
        previewText = "";
        statusText = "";
        renaming = false;
        conflictPending = false;
        open = true;
        reload();
    }
    function close(): void {
        open = false;
        secret = "";
        previewText = "";
        closed();
    }
    function reload(): void {
        if (!archivePath) return;
        statusText = "";
        backend.send(A.listLine(backend.nextId++, archivePath, secret));
    }
    function togglePick(p: string): void {
        const next = Object.assign({}, picked);
        next[p] = !next[p];
        picked = next;
    }
    function preview(p: string): void {
        if (!p) return;
        previewEntry = p;
        previewText = "";
        backend.send(A.previewLine(backend.nextId++, archivePath, p, secret));
    }
    function extractPicked(conflict: string): void {
        if (!selectedPaths.length || !destDir) return;
        conflictPending = false;
        backend.send(A.extractSelectedLine(backend.nextId++, archivePath, selectedPaths, destDir, secret, conflict || ""));
    }
    function deletePicked(): void {
        if (!selectedPaths.length) return;
        backend.send(A.deleteLine(backend.nextId++, archivePath, selectedPaths, secret));
    }
    function testArchive(): void {
        backend.send(A.testLine(backend.nextId++, archivePath, secret));
    }
    function addFiles(): void {
        FilePicker.pick({ title: I18n.tr("Chọn tệp thêm vào gói nén"), start: destDir }, p => {
            if (p) backend.send(A.addLine(backend.nextId++, archivePath, [p], secret));
        });
    }
    function startRename(p: string): void {
        renameFrom = p;
        renameField.text = p;
        renaming = true;
    }
    function commitRename(): void {
        const next = renameField.text.trim();
        if (!next || next === renameFrom) { renaming = false; return; }
        renaming = false;
        backend.send(A.renameLine(backend.nextId++, archivePath, renameFrom, next, secret));
    }
    function hear(m: var): void {
        if (!open || !m) return;
        if (m.ev === "archiveList") {
            needSecret = false;
            entries = m.entries || [];
            picked = {};
        } else if (m.ev === "archivePreview") {
            previewEntry = m.entry || "";
            previewText = m.text || "";
        } else if (m.ev === "archiveOk") {
            conflictPending = false;
            if (m.op === "archiveTest") statusText = I18n.tr("Gói nén nguyên vẹn");
            else if (m.op === "archiveExtractSelected") statusText = I18n.tr("Đã giải nén mục đã chọn");
            else { statusText = I18n.tr("Đã cập nhật gói nén"); reload(); }
        } else if (m.ev === "archiveError") {
            if (m.code === "password") { needSecret = true; statusText = I18n.tr("Cần mật khẩu đúng để mở gói nén"); }
            else if (m.code === "exists") { conflictPending = true; statusText = I18n.tr("Tệp đích đã tồn tại"); }
            else if (m.code === "format") statusText = I18n.tr("Định dạng này không hỗ trợ chỉnh sửa trực tiếp");
            else statusText = I18n.tr("Gói nén lỗi hoặc không đọc được");
        }
    }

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

        ColumnLayout {
            anchors.fill: parent
            anchors.margins: Theme.padding.large
            spacing: Theme.spacing.small

            RowLayout {
                Layout.fillWidth: true
                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "larger"; font.weight: Font.Medium; text: root.archivePath.split("/").pop() || I18n.tr("Gói nén") }
                Chip { icon: "verified"; text: I18n.tr("Kiểm tra"); onClicked: root.testArchive() }
                Chip { icon: "add"; text: I18n.tr("Thêm tệp"); onClicked: root.addFiles() }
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
                    onAccepted: { root.secret = pwField.text; root.reload(); }
                }
                Chip { text: I18n.tr("Mở khóa"); selected: true; onClicked: { root.secret = pwField.text; root.reload(); } }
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
                DialogField {
                    Layout.fillWidth: true
                    hint: I18n.tr("Tìm tệp trong gói nén…")
                    onTextChanged: root.query = text
                }
                Chip { visible: root.selectedPaths.length > 0; icon: "unarchive"; text: I18n.tr("Giải nén đã chọn"); selected: true; onClicked: root.extractPicked("") }
                Chip { visible: root.selectedPaths.length === 1; icon: "drive_file_rename_outline"; text: I18n.tr("Đổi tên"); onClicked: root.startRename(root.selectedPaths[0]) }
                Chip { visible: root.selectedPaths.length > 0; icon: "delete"; text: I18n.tr("Xoá"); onClicked: root.deletePicked() }
            }

            RowLayout {
                visible: root.conflictPending
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                StyledText { Layout.fillWidth: true; size: "small"; color: Theme.colors.m3error; text: I18n.tr("Tệp đích đã tồn tại") }
                Chip { text: I18n.tr("Bỏ qua"); onClicked: root.extractPicked("skip") }
                Chip { text: I18n.tr("Đổi tên"); onClicked: root.extractPicked("rename") }
                Chip { text: I18n.tr("Ghi đè"); onClicked: root.extractPicked("overwrite") }
                Chip { text: I18n.tr("Huỷ"); onClicked: root.conflictPending = false }
            }

            StyledText {
                visible: root.statusText !== "" && !root.conflictPending
                Layout.fillWidth: true
                size: "small"
                color: Theme.colors.m3primary
                text: root.statusText
            }

            Flickable {
                Layout.fillWidth: true
                Layout.fillHeight: true
                contentHeight: listCol.implicitHeight
                clip: true
                ColumnLayout {
                    id: listCol
                    width: parent.width
                    spacing: 2
                    Repeater {
                        model: root.shownEntries.slice(0, 120)
                        StyledRect {
                            required property var modelData
                            readonly property bool chosen: !!root.picked[modelData.path]
                            Layout.fillWidth: true
                            implicitHeight: 34
                            radius: Theme.rounding.small
                            color: chosen ? Theme.colors.m3secondaryContainer : Theme.tint(Theme.colors.m3surfaceContainer)
                            RowLayout {
                                anchors.fill: parent
                                anchors.leftMargin: 8; anchors.rightMargin: 8
                                spacing: 8
                                MaterialIcon { icon: modelData.dir ? "folder" : (modelData.encrypted ? "lock" : "description"); font.pixelSize: 16; color: Theme.colors.m3onSurfaceVariant }
                                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "small"; font.family: Theme.monoFamily; text: modelData.path }
                                StyledText { visible: !modelData.dir; size: "small"; color: Theme.colors.m3onSurfaceVariant; font.family: Theme.monoFamily; text: Sys.formatBytes(modelData.size) }
                                Chip { visible: !modelData.dir; text: I18n.tr("Xem trước"); onClicked: root.preview(modelData.path) }
                                Chip { text: chosen ? I18n.tr("Bỏ chọn") : I18n.tr("Chọn"); selected: chosen; onClicked: root.togglePick(modelData.path) }
                            }
                        }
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
