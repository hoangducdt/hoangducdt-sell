import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/editdiff.js" as D
import "../../../lib/editor.js" as E
import "../../../lib/proc.js" as Proc

StyledRect {
    id: root

    required property var win
    property bool open: false
    property string mode: "hunk"
    property string dirA: ""
    property string dirB: ""
    property string dirC: ""
    property string dirFilter: "diff"
    property var dirItems: []
    property string gitRoot: ""
    property var gitItems: []
    property string basePath: ""
    property string leftPath: ""
    property string rightPath: ""
    property var mergeChunks: []
    property var mergeChoices: ({})

    readonly property var activeHunk: {
        if (!win.pair || !win.differences.length) return null;
        const side = win.pane === 1 ? "b" : "a";
        const line = win.view && win.view.main ? win.view.main.h.l : 0;
        return D.hunkAt(win.differences, side, line) || D.near(win.differences, side, line, 1);
    }
    readonly property var inlinePair: {
        const h = activeHunk;
        if (!h || !win.leftDoc || !win.rightDoc) return null;
        const la = win.leftDoc.buf.lines.slice(h.a, h.a + Math.min(h.an, 4)).join("\n");
        const rb = win.rightDoc.buf.lines.slice(h.b, h.b + Math.min(h.bn, 4)).join("\n");
        return D.inlineDiff(la, rb);
    }
    readonly property var conflicts: win.doc && win.doc.buf ? D.parseConflicts(win.doc.buf.lines) : []
    readonly property var shownDirItems: {
        if (dirFilter === "all") return dirItems;
        if (dirFilter === "only") return dirItems.filter(x => x.status === "leftOnly" || x.status === "rightOnly" || x.status === "thirdOnly" || x.status === "partial");
        return dirItems.filter(x => x.status !== "same");
    }

    visible: open || !!win.pair
    implicitHeight: visible ? Math.min(260, col.implicitHeight + 16) : 0
    color: Theme.colors.m3surfaceContainerHigh

    function showMode(m: string): void {
        mode = m;
        open = true;
        if (m === "git") refreshGit();
    }
    function refreshDirs(): void {
        const argv = D.dirDiffArgv(dirA, dirB, dirC);
        if (!argv || dirProc.running) return;
        dirProc.command = Proc.run(argv);
        dirProc.running = true;
    }
    function refreshGit(): void {
        const startDir = win.doc && win.doc.file ? E.dirOf(win.doc.file) : Paths.home;
        const argv = D.gitStatusArgv(startDir);
        if (!argv || gitProc.running) return;
        gitProc.command = Proc.run(argv);
        gitProc.running = true;
    }
    function compareGitFile(rel: string, headRel: string): void {
        if (!gitRoot || !rel || gitShowProc.running) return;
        const refPath = headRel || rel;
        const argv = D.gitShowArgv(gitRoot, refPath);
        if (!argv) return;
        gitShowProc.rel = rel;
        gitShowProc.headRel = refPath;
        gitShowProc.command = Proc.run(argv);
        gitShowProc.running = true;
    }
    function copyEntry(src: string, dst: string): void {
        const argv = D.copyFileArgv(src, dst);
        if (!argv || copyProc.running) return;
        copyProc.command = Proc.run(argv);
        copyProc.running = true;
    }
    function runMerge3(): void {
        if (!basePath || !leftPath || !rightPath || mergeReadProc.running) return;
        mergeReadProc.command = Proc.run(["python3", "-I", "-c",
            "import json,sys; print(json.dumps([open(p,'r',encoding='utf-8',errors='replace').read().splitlines() for p in sys.argv[1:]]))",
            basePath, leftPath, rightPath]);
        mergeReadProc.running = true;
    }

    Process {
        id: dirProc
        stdout: StdioCollector { onStreamFinished: root.dirItems = D.parseDirDiff(text, root.dirC !== "") }
    }
    Process {
        id: copyProc
        onExited: root.refreshDirs()
    }
    Process {
        id: gitProc
        stdout: StdioCollector {
            onStreamFinished: {
                const s = D.parseGitStatus(text);
                root.gitRoot = s.root;
                root.gitItems = s.files;
            }
        }
    }
    Process {
        id: gitShowProc
        property string rel: ""
        property string headRel: ""
        stdout: StdioCollector {
            onStreamFinished: {
                const full = root.gitRoot + "/" + gitShowProc.rel;
                win.openFile(full);
                const workDoc = win.docs.find(x => x.file === full);
                const headDoc = win.openMemoryTab("HEAD: " + (gitShowProc.headRel || gitShowProc.rel), text, true);
                if (workDoc && headDoc) win.startCompare(headDoc.key, workDoc.key);
            }
        }
    }
    Process {
        id: mergeReadProc
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const arr = JSON.parse(text);
                    if (Array.isArray(arr) && arr.length === 3) {
                        root.mergeChoices = {};
                        root.mergeChunks = D.merge3(arr[0], arr[1], arr[2]);
                    }
                } catch (e) { root.mergeChunks = []; }
            }
        }
    }

    ColumnLayout {
        id: col
        anchors.left: parent.left; anchors.right: parent.right; anchors.top: parent.top
        anchors.margins: 8
        spacing: 6

        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            Chip { icon: "compare_arrows"; text: I18n.tr("Khối khác"); selected: root.mode === "hunk"; visible: !!win.pair; onClicked: root.mode = "hunk" }
            Chip { icon: "folder_copy"; text: I18n.tr("Thư mục"); selected: root.mode === "folders"; onClicked: root.mode = "folders" }
            Chip { icon: "commit"; text: I18n.tr("Kho Git"); selected: root.mode === "git"; onClicked: { root.mode = "git"; root.refreshGit(); } }
            Chip { icon: "call_merge"; text: I18n.tr("Gộp 3 chiều"); selected: root.mode === "merge"; onClicked: root.mode = "merge" }
            Item { Layout.fillWidth: true }
            Chip { visible: !!win.pair; icon: "arrow_forward"; text: I18n.tr("Chép khối sang phải"); onClicked: win.applyDiffHunk("a->b") }
            Chip { visible: !!win.pair; icon: "arrow_back"; text: I18n.tr("Chép khối sang trái"); onClicked: win.applyDiffHunk("b->a") }
            Chip { visible: !!win.pair; icon: "arrow_upward"; text: I18n.tr("Trước"); onClicked: win.nextDifference(-1) }
            Chip { visible: !!win.pair; icon: "arrow_downward"; text: I18n.tr("Sau"); onClicked: win.nextDifference(1) }
            IconButton { icon: "close"; padding: 4; onClicked: { root.open = false; if (win.pair) win.stopCompare(); } }
        }

        RowLayout {
            visible: root.mode === "hunk" && root.inlinePair !== null
            Layout.fillWidth: true
            spacing: 8
            StyledRect {
                Layout.fillWidth: true
                implicitHeight: Math.min(96, leftInline.implicitHeight + 8)
                radius: Theme.rounding.small
                color: Theme.colors.m3surfaceContainer
                StyledText {
                    id: leftInline
                    anchors.fill: parent; anchors.margins: 4
                    textFormat: Text.RichText
                    wrapMode: Text.WrapAnywhere
                    size: "small"
                    font.family: Theme.monoFamily
                    text: root.inlinePair ? D.inlineHtml(root.inlinePair.a, Theme.colors.m3errorContainer, Theme.colors.m3onErrorContainer) : ""
                }
            }
            StyledRect {
                Layout.fillWidth: true
                implicitHeight: Math.min(96, rightInline.implicitHeight + 8)
                radius: Theme.rounding.small
                color: Theme.colors.m3surfaceContainer
                StyledText {
                    id: rightInline
                    anchors.fill: parent; anchors.margins: 4
                    textFormat: Text.RichText
                    wrapMode: Text.WrapAnywhere
                    size: "small"
                    font.family: Theme.monoFamily
                    text: root.inlinePair ? D.inlineHtml(root.inlinePair.b, Theme.colors.m3primaryContainer, Theme.colors.m3onPrimaryContainer) : ""
                }
            }
        }

        ColumnLayout {
            visible: root.mode === "folders"
            Layout.fillWidth: true
            spacing: 4
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                Chip { icon: "folder_open"; text: root.dirA ? E.nameOf(root.dirA) : I18n.tr("Thư mục A"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn thư mục A"), dir: true }, p => { if (p) { root.dirA = p; root.refreshDirs(); } }) }
                Chip { icon: "folder_open"; text: root.dirB ? E.nameOf(root.dirB) : I18n.tr("Thư mục B"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn thư mục B"), dir: true }, p => { if (p) { root.dirB = p; root.refreshDirs(); } }) }
                Chip { icon: "folder_open"; text: root.dirC ? E.nameOf(root.dirC) : I18n.tr("Thư mục C (tùy chọn)"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn thư mục C"), dir: true }, p => { if (p) { root.dirC = p; root.refreshDirs(); } }) }
                Chip { text: I18n.tr("Khác nhau"); selected: root.dirFilter === "diff"; onClicked: root.dirFilter = "diff" }
                Chip { text: I18n.tr("Chỉ 1 bên"); selected: root.dirFilter === "only"; onClicked: root.dirFilter = "only" }
                Chip { text: I18n.tr("Tất cả"); selected: root.dirFilter === "all"; onClicked: root.dirFilter = "all" }
            }
            Flickable {
                Layout.fillWidth: true; implicitHeight: Math.min(150, dirCol.implicitHeight); contentHeight: dirCol.implicitHeight; clip: true
                ColumnLayout {
                    id: dirCol; width: parent.width; spacing: 2
                    Repeater {
                        model: root.shownDirItems.slice(0, 60)
                        RowLayout {
                            required property var modelData
                            Layout.fillWidth: true; spacing: 6
                            StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "small"; font.family: Theme.monoFamily; text: modelData.rel + " (" + modelData.status + ")" }
                            Chip { visible: modelData.inA && modelData.inB; text: I18n.tr("So sánh"); onClicked: { win.openFile(root.dirA + "/" + modelData.rel); win.openFile(root.dirB + "/" + modelData.rel); const da = win.docs.find(x => x.file === root.dirA + "/" + modelData.rel), db = win.docs.find(x => x.file === root.dirB + "/" + modelData.rel); if (da && db) win.startCompare(da.key, db.key); } }
                            Chip { visible: modelData.inA && root.dirB !== ""; text: "A → B"; onClicked: root.copyEntry(root.dirA + "/" + modelData.rel, root.dirB + "/" + modelData.rel) }
                            Chip { visible: modelData.inB && root.dirA !== ""; text: "B → A"; onClicked: root.copyEntry(root.dirB + "/" + modelData.rel, root.dirA + "/" + modelData.rel) }
                        }
                    }
                }
            }
        }

        ColumnLayout {
            visible: root.mode === "git"
            Layout.fillWidth: true
            spacing: 4
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                StyledText { Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: root.gitRoot ? root.gitRoot : I18n.tr("Không nằm trong kho Git") }
                Chip { icon: "refresh"; text: I18n.tr("Làm mới"); onClicked: root.refreshGit() }
            }
            Flickable {
                Layout.fillWidth: true; implicitHeight: Math.min(150, gitCol.implicitHeight); contentHeight: gitCol.implicitHeight; clip: true
                ColumnLayout {
                    id: gitCol; width: parent.width; spacing: 2
                    Repeater {
                        model: root.gitItems.slice(0, 60)
                        RowLayout {
                            required property var modelData
                            Layout.fillWidth: true; spacing: 6
                            StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "small"; font.family: Theme.monoFamily; text: modelData.code + " " + modelData.path }
                            Chip { visible: modelData.status === "modified" || modelData.status === "renamed" || modelData.status === "conflict"; text: I18n.tr("So với HEAD"); onClicked: root.compareGitFile(modelData.path, modelData.origPath || "") }
                            Chip { visible: modelData.status === "conflict"; text: I18n.tr("Giải xung đột"); onClicked: { win.openFile(root.gitRoot + "/" + modelData.path); root.mode = "merge"; } }
                        }
                    }
                }
            }
        }

        ColumnLayout {
            visible: root.mode === "merge"
            Layout.fillWidth: true
            spacing: 4
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                Chip { icon: "description"; text: root.basePath ? E.nameOf(root.basePath) : I18n.tr("Tệp gốc (Base)"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn tệp gốc") }, p => { if (p) { root.basePath = p; root.runMerge3(); } }) }
                Chip { icon: "description"; text: root.leftPath ? E.nameOf(root.leftPath) : I18n.tr("Tệp trái"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn tệp trái") }, p => { if (p) { root.leftPath = p; root.runMerge3(); } }) }
                Chip { icon: "description"; text: root.rightPath ? E.nameOf(root.rightPath) : I18n.tr("Tệp phải"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn tệp phải") }, p => { if (p) { root.rightPath = p; root.runMerge3(); } }) }
                Chip { visible: root.mergeChunks.length > 0; icon: "done_all"; text: I18n.tr("Mở kết quả gộp"); onClicked: win.openMemoryTab(I18n.tr("Kết quả gộp"), D.renderMerge3(root.mergeChunks, root.mergeChoices).join("\n"), false) }
            }
            Repeater {
                model: root.conflicts.slice(0, 10)
                RowLayout {
                    required property var modelData
                    required property int index
                    Layout.fillWidth: true; spacing: 6
                    StyledText { Layout.fillWidth: true; size: "small"; text: I18n.tr("Xung đột dòng ") + (modelData.start + 1) + " (" + modelData.leftLabel + " ↔ " + modelData.rightLabel + ")" }
                    Chip { text: I18n.tr("Chọn trái"); onClicked: win.replaceDocLines(win.doc, D.resolveConflict(win.doc.buf.lines, modelData, "left")) }
                    Chip { visible: Array.isArray(modelData.base); text: I18n.tr("Chọn gốc"); onClicked: win.replaceDocLines(win.doc, D.resolveConflict(win.doc.buf.lines, modelData, "base")) }
                    Chip { text: I18n.tr("Chọn phải"); onClicked: win.replaceDocLines(win.doc, D.resolveConflict(win.doc.buf.lines, modelData, "right")) }
                    Chip { text: I18n.tr("Chọn cả hai"); onClicked: win.replaceDocLines(win.doc, D.resolveConflict(win.doc.buf.lines, modelData, "both")) }
                }
            }
        }
    }
}
