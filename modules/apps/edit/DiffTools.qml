import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../files"
import "../../../lib/editdiff.js" as D
import "../../../lib/editor.js" as E
import "../../../lib/proc.js" as Proc

StyledRect {
    id: root

    required property var win
    property bool open: false
    property string mode: "hunk"
    property string dirA: ""
    property bool dirAgain: false
    property bool dirFailed: false
    property string dirB: ""
    property string dirC: ""
    property string dirFilter: "diff"
    property string dirNameFilter: ""
    property string dirExclude: ""
    property bool dirFast: false
    property var dirItems: []
    property string gitRoot: ""
    property string vcsKind: ""
    readonly property string baseName: ({ git: "HEAD", hg: ".", svn: "BASE", bzr: "basis" })[vcsKind] || "HEAD"
    readonly property bool isGit: vcsKind === "git"
    property var gitItems: []
    property string commitMsg: ""
    property string basePath: ""
    property string leftPath: ""
    property string rightPath: ""
    property string mergeOutPath: ""
    property var mergeChunks: []
    property var mergeChoices: ({})
    readonly property var mergeList: D.mergeConflicts(mergeChunks)
    readonly property int mergeLeft: D.mergeOpen(mergeChunks, mergeChoices)
    readonly property string patternError: D.compileFilter(win.diffOpts.ignorePattern).error

    readonly property var activeHunk: {
        if (!win.pair || !win.differences.length) return null;
        const side = win.pane === 1 ? "b" : "a";
        const line = win.view && win.view.main ? win.view.main.h.l : 0;
        return D.hunkAt(win.differences, side, line) || D.near(win.differences, side, line, 1);
    }
    readonly property var inlinePair: {
        const h = activeHunk;
        if (!h || !win.leftDoc || !win.leftDoc.live || !win.rightDoc || !win.rightDoc.live) return null;
        const la = win.leftDoc.buf.lines.slice(h.a, h.a + Math.min(h.an, 4)).join("\n");
        const rb = win.rightDoc.buf.lines.slice(h.b, h.b + Math.min(h.bn, 4)).join("\n");
        return D.inlineDiff(la, rb);
    }
    readonly property var target: win.triple ? win.midDoc : win.doc
    readonly property var conflicts: target && target.live ? D.parseConflicts(target.live.buf.lines) : []
    readonly property var shownDirItems: D.filterDirItems(dirItems, dirFilter, dirNameFilter)

    visible: open || !!win.pair
    readonly property bool lists: open && (mode === "folders" || mode === "git" || mode === "merge")
    readonly property var dirs: [dirA, dirB, dirC]
    implicitHeight: !visible ? 0 : lists ? Math.max(150, win.height * 0.42) : col.implicitHeight + 16
    color: Theme.colors.m3surfaceContainerHigh

    function showMode(m: string): void {
        mode = m;
        open = true;
        if (m === "git") refreshGit();
        if (m === "folders") refreshDirs();
    }
    function openDirs(paths: var): void {
        if (!Array.isArray(paths) || paths.length < 2) return;
        dirA = paths[0] || "";
        dirB = paths[1] || "";
        dirC = paths[2] || "";
        showMode("folders");
    }
    function openMergeCli(base: string, left: string, right: string, outPath: string): void {
        basePath = base || "";
        leftPath = left || "";
        rightPath = right || "";
        mergeOutPath = outPath || "";
        showMode("merge");
        runMerge3();
    }
    function refreshDirs(): void {
        const argv = D.dirDiffArgv(dirA, dirB, dirC, { fast: dirFast, exclude: dirExclude });
        if (!argv) return;
        if (dirProc.running) { dirAgain = true; return; }
        dirAgain = false;
        dirProc.third = dirC !== "";
        dirProc.command = Proc.run(argv);
        dirProc.running = true;
    }
    function runGitAction(argv: var, okMsg: string, clearCommit: bool): void {
        if (!argv || gitActProc.running) return;
        gitActProc.okMsg = okMsg || "";
        gitActProc.clearCommit = !!clearCommit;
        gitActProc.command = Proc.run(argv);
        gitActProc.running = true;
    }
    function refreshGit(): void {
        const startDir = win.doc && win.doc.file ? E.dirOf(win.doc.file) : Paths.home;
        const argv = D.vcsStatusArgv(startDir);
        if (!argv || gitProc.running) return;
        gitProc.command = Proc.run(argv);
        gitProc.running = true;
    }
    function compareGitFile(rel: string, headRel: string): void {
        if (!gitRoot || !rel || gitShowProc.running) return;
        const refPath = headRel || rel;
        const argv = D.vcsShowArgv(vcsKind, gitRoot, refPath);
        if (!argv) return;
        gitShowProc.rel = rel;
        gitShowProc.headRel = refPath;
        gitShowProc.command = Proc.run(argv);
        gitShowProc.running = true;
    }
    function change(argv: var): void {
        if (!argv || copyProc.running) return;
        copyProc.command = Proc.run(argv);
        copyProc.running = true;
    }
    function compareFiles(a: string, b: string): void {
        win.openFile(a);
        win.openFile(b);
        const da = win.docs.find(x => x.file === a), db = win.docs.find(x => x.file === b);
        if (da && db) win.startCompare(da.key, db.key);
    }
    function choose(i: int, c: string): void {
        const next = Object.assign({}, mergeChoices);
        next[i] = c;
        mergeChoices = next;
    }
    function saveMerge(): void {
        FilePicker.pick({ title: I18n.tr("Lưu kết quả gộp"), save: true, start: leftPath }, p => { if (p) { mergeOutPath = p; win.writeTextFile(p, D.renderMerge3(mergeChunks, mergeChoices).join("\n"), I18n.tr("Đã ghi kết quả gộp")); } });
    }
    function runMerge3(): void {
        if (!basePath || !leftPath || !rightPath || mergeReadProc.running) return;
        mergeReadProc.command = Proc.run(["python3", "-I", "-c",
            "import json,sys; print(json.dumps([open(p,'r',encoding='utf-8',newline='').read().split(chr(10)) for p in sys.argv[1:]]))",
            basePath, leftPath, rightPath]);
        mergeReadProc.running = true;
    }

    Process {
        id: dirProc
        property bool third: false
        stdout: StdioCollector { onStreamFinished: { const got = D.parseDirDiff(text, dirProc.third); root.dirFailed = !got; root.dirItems = got || []; } }
        onExited: if (root.dirAgain) Qt.callLater(root.refreshDirs)
    }
    Process {
        id: copyProc
        stderr: StdioCollector { id: copyErr }
        onExited: code => { if (code !== 0) win.say(I18n.tr("Không chép được") + ": " + copyErr.text.trim().split("\n").pop()); root.refreshDirs(); }
    }
    Process {
        id: gitProc
        stdout: StdioCollector {
            onStreamFinished: {
                const s = D.parseVcsStatus(text);
                root.vcsKind = s.kind;
                root.gitRoot = s.root;
                root.gitItems = s.files;
            }
        }
    }
    Process {
        id: gitActProc
        property string okMsg: ""
        property bool clearCommit: false
        stderr: StdioCollector { id: gitActErr }
        onExited: code => {
            if (code !== 0) win.say(gitActErr.text.trim().split("\n").pop() || I18n.tr("Lệnh quản lý phiên bản thất bại"));
            else {
                if (gitActProc.clearCommit) { root.commitMsg = ""; commitField.text = ""; }
                if (gitActProc.okMsg) win.say(gitActProc.okMsg);
            }
            root.refreshGit();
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
                const headDoc = win.openMemoryTab(root.baseName + ": " + (gitShowProc.headRel || gitShowProc.rel), text, true);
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
                } catch (e) { root.mergeChunks = []; win.say(I18n.tr("Không đọc được tệp: cả ba tệp phải là chữ UTF-8")); }
            }
        }
    }

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: 8 }
        height: root.lists ? parent.height - 16 : implicitHeight
        spacing: 6

        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            Chip { icon: "compare_arrows"; text: I18n.tr("Khối khác"); selected: root.mode === "hunk"; visible: !!win.pair; onClicked: root.mode = "hunk" }
            Chip { icon: "folder_copy"; text: I18n.tr("Thư mục"); selected: root.mode === "folders"; onClicked: root.showMode("folders") }
            Chip { icon: "commit"; text: I18n.tr("Kho mã"); selected: root.mode === "git"; onClicked: root.showMode("git") }
            Chip { icon: "call_merge"; text: I18n.tr("Gộp 3 chiều"); selected: root.mode === "merge"; onClicked: root.showMode("merge") }
            Item { Layout.fillWidth: true }
            Chip { visible: !!win.pair; icon: "arrow_forward"; text: win.triple ? I18n.tr("Trái → Giữa") : I18n.tr("Chép khối sang phải"); onClicked: win.applyDiffHunk("a->b") }
            Chip { visible: !!win.pair; icon: "arrow_back"; text: win.triple ? I18n.tr("Phải → Giữa") : I18n.tr("Chép khối sang trái"); onClicked: win.applyDiffHunk("b->a") }
            Chip { visible: !!win.pair && !win.triple; icon: "download"; text: I18n.tr("Lưu tệp vá"); onClicked: win.savePatch() }
            Chip { visible: !!win.pair; icon: "arrow_upward"; text: I18n.tr("Trước"); onClicked: win.nextDifference(-1) }
            Chip { visible: !!win.pair; icon: "arrow_downward"; text: I18n.tr("Sau"); onClicked: win.nextDifference(1) }
            IconButton { icon: "close"; padding: 4; onClicked: { root.open = false; if (win.pair) win.stopCompare(); } }
        }

        RowLayout {
            visible: !!win.pair && root.mode === "hunk"
            Layout.fillWidth: true
            spacing: 6
            Chip { text: I18n.tr("Bỏ khoảng trắng"); selected: !!win.diffOpts.ignoreSpace; onClicked: win.setDiffOpt("ignoreSpace", !win.diffOpts.ignoreSpace) }
            Chip { text: I18n.tr("Bỏ dòng trống"); selected: !!win.diffOpts.ignoreBlank; onClicked: win.setDiffOpt("ignoreBlank", !win.diffOpts.ignoreBlank) }
            DialogField {
                Layout.fillWidth: true
                hint: I18n.tr("Bỏ mẫu khớp regex…")
                onTextChanged: win.setDiffOpt("ignorePattern", text)
            }
            StyledText { visible: root.patternError !== ""; size: "small"; color: Theme.colors.m3error; text: I18n.tr("Mẫu lỗi") }
            Chip { icon: "anchor"; text: I18n.tr("Đặt điểm đồng bộ"); onClicked: win.addSyncPointNow() }
            Chip { visible: win.syncCount > 0; icon: "link_off"; text: I18n.tr("Xóa điểm đồng bộ (%1)").arg(win.syncCount); onClicked: win.clearSyncPoints() }
        }

        RowLayout {
            visible: root.mode === "hunk" && !win.triple && root.inlinePair !== null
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
                    elide: Text.ElideNone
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
                    elide: Text.ElideNone
                    wrapMode: Text.WrapAnywhere
                    size: "small"
                    font.family: Theme.monoFamily
                    text: root.inlinePair ? D.inlineHtml(root.inlinePair.b, Theme.colors.m3primaryContainer, Theme.colors.m3onPrimaryContainer) : ""
                }
            }
        }

        ColumnLayout {
            visible: root.lists && root.mode === "folders"
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 4
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                Chip { icon: "folder_open"; text: root.dirA ? E.nameOf(root.dirA) : I18n.tr("Thư mục A"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn thư mục A"), folder: true }, p => { if (p) { root.dirA = p; root.refreshDirs(); } }) }
                Chip { icon: "folder_open"; text: root.dirB ? E.nameOf(root.dirB) : I18n.tr("Thư mục B"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn thư mục B"), folder: true }, p => { if (p) { root.dirB = p; root.refreshDirs(); } }) }
                Chip { icon: "folder_open"; text: root.dirC ? E.nameOf(root.dirC) : I18n.tr("Thư mục C (tùy chọn)"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn thư mục C"), folder: true }, p => { if (p) { root.dirC = p; root.refreshDirs(); } }) }
                Chip { text: I18n.tr("Khác nhau"); selected: root.dirFilter === "diff"; onClicked: root.dirFilter = "diff" }
                Chip { text: I18n.tr("Chỉ 1 bên"); selected: root.dirFilter === "only"; onClicked: root.dirFilter = "only" }
                Chip { text: I18n.tr("Tất cả"); selected: root.dirFilter === "all"; onClicked: root.dirFilter = "all" }
                Chip { text: I18n.tr("So nhanh (cỡ & ngày)"); selected: root.dirFast; onClicked: { root.dirFast = !root.dirFast; root.refreshDirs(); } }
                Item { Layout.fillWidth: true }
                Chip { visible: root.dirA !== "" && root.dirB !== ""; icon: "refresh"; text: I18n.tr("Làm mới"); onClicked: root.refreshDirs() }
            }
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                DialogField {
                    Layout.fillWidth: true
                    hint: I18n.tr("Lọc tên hoặc mẫu (vd. *.qml)…")
                    onTextChanged: root.dirNameFilter = text
                }
                DialogField {
                    Layout.fillWidth: true
                    hint: I18n.tr("Loại trừ (vd. *.log, build)…")
                    onAccepted: { root.dirExclude = text; root.refreshDirs(); }
                    onTextChanged: root.dirExclude = text
                }
            }
            StyledText { visible: text !== ""; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: dirProc.running ? I18n.tr("Đang so sánh…") : root.dirFailed ? I18n.tr("Không so sánh được hai thư mục") : root.dirA && root.dirB ? (root.shownDirItems.length ? I18n.tr("%1 mục").arg(root.shownDirItems.length) : I18n.tr("Không có gì khác nhau")) : I18n.tr("Chọn hai thư mục để so sánh") }
            ListView {
                Layout.fillWidth: true; Layout.fillHeight: true
                clip: true; spacing: 2
                boundsBehavior: Flickable.StopAtBounds
                model: root.shownDirItems
                delegate: RowLayout {
                    id: pairRow
                    required property var modelData
                    width: ListView.view.width
                    height: 34
                    spacing: 6
                    StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "small"; font.family: Theme.monoFamily; text: pairRow.modelData.rel }
                    StyledText { size: "small"; color: pairRow.modelData.status === "same" ? Theme.colors.m3onSurfaceVariant : pairRow.modelData.status === "changed" ? Theme.colors.m3primary : Theme.colors.m3tertiary; text: I18n.tr(D.DIR_STATES[pairRow.modelData.status]) }
                    Repeater {
                        model: D.compareSteps(pairRow.modelData, root.dirs)
                        Chip {
                            required property var modelData
                            text: modelData.pair ? I18n.tr("So sánh %1").arg(modelData.pair) : modelData.paths.length === 3 ? I18n.tr("So sánh 3 bên") : I18n.tr("So sánh")
                            onClicked: if (modelData.paths.length === 3) win.openThreePanes(modelData.paths[0], modelData.paths[1], modelData.paths[2]); else root.compareFiles(modelData.paths[0], modelData.paths[1])
                        }
                    }
                    Repeater {
                        model: D.copySteps(pairRow.modelData, root.dirs)
                        ConfirmChip {
                            required property var modelData
                            label: modelData.label
                            confirmLabel: I18n.tr("Bấm lần nữa để ghi đè")
                            onClicked: if (!modelData.over) { armed = false; root.change(D.copyFileArgv(modelData.from, modelData.to)); }
                            onConfirmed: if (modelData.over) root.change(D.copyFileArgv(modelData.from, modelData.to))
                        }
                    }
                    IconButton { visible: D.onlyAt(pairRow.modelData, root.dirs) !== ""; icon: "delete"; padding: 4; tooltip: I18n.tr("Bỏ vào thùng rác"); onClicked: root.change(["gio", "trash", "--", D.onlyAt(pairRow.modelData, root.dirs)]) }
                }
            }
        }

        ColumnLayout {
            visible: root.lists && root.mode === "git"
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 4
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: root.gitRoot ? ({ git: "Git", hg: "Mercurial", svn: "Subversion", bzr: "Breezy" })[root.vcsKind] + " · " + root.gitRoot : I18n.tr("Không nằm trong kho mã nào (Git, Mercurial, Subversion, Breezy)") }
                Chip { icon: "refresh"; text: I18n.tr("Làm mới"); onClicked: root.refreshGit() }
            }
            RowLayout {
                visible: root.gitRoot !== ""
                Layout.fillWidth: true; spacing: 6
                DialogField {
                    id: commitField
                    Layout.fillWidth: true
                    hint: I18n.tr("Thông điệp commit…")
                    onTextChanged: root.commitMsg = text
                    onAccepted: if (root.commitMsg.trim()) root.runGitAction(D.vcsCommitArgv(root.vcsKind, root.gitRoot, root.commitMsg), I18n.tr("Đã commit"), true)
                }
                Chip {
                    icon: "check"
                    text: I18n.tr("Commit")
                    selected: root.commitMsg.trim() !== ""
                    onClicked: if (root.commitMsg.trim()) root.runGitAction(D.vcsCommitArgv(root.vcsKind, root.gitRoot, root.commitMsg), I18n.tr("Đã commit"), true)
                }
            }
            ListView {
                Layout.fillWidth: true; Layout.fillHeight: true
                clip: true; spacing: 2
                boundsBehavior: Flickable.StopAtBounds
                model: root.gitItems
                delegate: RowLayout {
                    id: gitRow
                    required property var modelData
                    width: ListView.view.width
                    height: 34
                    spacing: 6
                    StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "small"; font.family: Theme.monoFamily; text: gitRow.modelData.code + " " + gitRow.modelData.path }
                    Chip { visible: ["modified", "renamed", "conflict"].includes(gitRow.modelData.status); text: root.isGit ? I18n.tr("So với HEAD") : I18n.tr("So với bản gốc"); onClicked: root.compareGitFile(gitRow.modelData.path, gitRow.modelData.origPath || "") }
                    Chip {
                        visible: root.isGit
                        text: D.gitIsStaged(gitRow.modelData.code) ? I18n.tr("Bỏ khỏi chỉ mục") : I18n.tr("Đưa vào chỉ mục")
                        onClicked: root.runGitAction(D.gitIsStaged(gitRow.modelData.code) ? D.gitUnstageArgv(root.gitRoot, gitRow.modelData.path) : D.gitStageArgv(root.gitRoot, gitRow.modelData.path), "", false)
                    }
                    Chip {
                        visible: !root.isGit && gitRow.modelData.status === "untracked"
                        text: I18n.tr("Thêm vào kho")
                        onClicked: root.runGitAction(D.vcsAddArgv(root.vcsKind, root.gitRoot, gitRow.modelData.path), "", false)
                    }
                    ConfirmChip {
                        visible: !root.isGit || D.gitCanDiscard(gitRow.modelData.code)
                        label: I18n.tr("Bỏ thay đổi")
                        confirmLabel: I18n.tr("Bấm lần nữa để bỏ")
                        onConfirmed: root.runGitAction(D.vcsDiscardArgv(root.vcsKind, root.gitRoot, gitRow.modelData.path, gitRow.modelData.status), I18n.tr("Đã bỏ thay đổi"), false)
                    }
                    Chip { visible: gitRow.modelData.status === "conflict"; text: I18n.tr("Giải xung đột"); onClicked: { win.openFile(root.gitRoot + "/" + gitRow.modelData.path); root.mode = "merge"; } }
                }
            }
        }

        ColumnLayout {
            visible: root.lists && root.mode === "merge"
            Layout.fillWidth: true
            Layout.fillHeight: true
            spacing: 4
            RowLayout {
                Layout.fillWidth: true; spacing: 6
                Chip { icon: "description"; text: root.basePath ? E.nameOf(root.basePath) : I18n.tr("Tệp gốc (Base)"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn tệp gốc") }, p => { if (p) { root.basePath = p; root.runMerge3(); } }) }
                Chip { icon: "description"; text: root.leftPath ? E.nameOf(root.leftPath) : I18n.tr("Tệp trái"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn tệp trái") }, p => { if (p) { root.leftPath = p; root.runMerge3(); } }) }
                Chip { icon: "description"; text: root.rightPath ? E.nameOf(root.rightPath) : I18n.tr("Tệp phải"); onClicked: FilePicker.pick({ title: I18n.tr("Chọn tệp phải") }, p => { if (p) { root.rightPath = p; root.runMerge3(); } }) }
                Chip { visible: root.basePath !== "" && root.leftPath !== "" && root.rightPath !== ""; icon: "view_column"; text: I18n.tr("Mở 3 khung"); onClicked: win.openThreePanes(root.leftPath, root.basePath, root.rightPath) }
            }
            RowLayout {
                visible: root.mergeChunks.length > 0
                Layout.fillWidth: true; spacing: 6
                Chip { icon: "done_all"; text: I18n.tr("Mở kết quả gộp"); onClicked: win.openMemoryTab(I18n.tr("Kết quả gộp"), D.renderMerge3(root.mergeChunks, root.mergeChoices).join("\n"), false) }
                Chip { visible: root.mergeChunks.length > 0 && root.mergeOutPath !== "" && root.mergeLeft === 0; icon: "save"; text: I18n.tr("Ghi ra tệp đích"); selected: true; onClicked: win.writeTextFile(root.mergeOutPath, D.renderMerge3(root.mergeChunks, root.mergeChoices).join("\n"), I18n.tr("Đã ghi kết quả gộp")) }
                Chip { visible: root.mergeChunks.length > 0 && root.mergeLeft === 0; icon: "save_as"; text: I18n.tr("Lưu kết quả gộp…"); onClicked: root.saveMerge() }
            }
            StyledText { visible: root.mergeList.length > 0; size: "small"; color: root.mergeLeft ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant; text: root.mergeLeft ? I18n.tr("Còn %1 chỗ xung đột chưa chọn").arg(root.mergeLeft) : I18n.tr("Đã chọn hết %1 chỗ xung đột").arg(root.mergeList.length) }
            ListView {
                visible: root.mergeList.length > 0
                Layout.fillWidth: true; Layout.fillHeight: true
                clip: true; spacing: 2
                boundsBehavior: Flickable.StopAtBounds
                model: root.mergeList
                delegate: ColumnLayout {
                    id: chunkRow
                    required property var modelData
                    readonly property string picked: root.mergeChoices[modelData.index] || ""
                    width: ListView.view.width
                    spacing: 2
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 6
                        StyledText { size: "small"; text: I18n.tr("Dòng %1").arg(chunkRow.modelData.line + 1) }
                        StyledText { Layout.fillWidth: true; elide: Text.ElideRight; size: "small"; font.family: Theme.monoFamily; color: Theme.colors.m3onSurfaceVariant; text: (chunkRow.modelData.left[0] ?? "") + "  ↔  " + (chunkRow.modelData.right[0] ?? "") }
                    }
                    Flow {
                        Layout.fillWidth: true
                        spacing: 6
                        Chip { text: I18n.tr("Chọn trái"); selected: chunkRow.picked === "left"; onClicked: root.choose(chunkRow.modelData.index, "left") }
                        Chip { text: I18n.tr("Chọn gốc"); selected: chunkRow.picked === "base"; onClicked: root.choose(chunkRow.modelData.index, "base") }
                        Chip { text: I18n.tr("Chọn phải"); selected: chunkRow.picked === "right"; onClicked: root.choose(chunkRow.modelData.index, "right") }
                        Chip { text: I18n.tr("Chọn cả hai"); selected: chunkRow.picked === "both"; onClicked: root.choose(chunkRow.modelData.index, "both") }
                    }
                }
            }
            StyledText { visible: root.conflicts.length > 0; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: I18n.tr("Còn %1 chỗ xung đột trong tệp đang mở").arg(root.conflicts.length) }
            ListView {
                Layout.fillWidth: true; Layout.fillHeight: true
                clip: true; spacing: 2
                boundsBehavior: Flickable.StopAtBounds
                model: root.conflicts
                delegate: RowLayout {
                    id: clashRow
                    required property var modelData
                    width: ListView.view.width
                    height: 34
                    spacing: 6
                    StyledText { Layout.fillWidth: true; elide: Text.ElideMiddle; size: "small"; text: I18n.tr("Xung đột dòng ") + (clashRow.modelData.start + 1) + " (" + clashRow.modelData.leftLabel + " ↔ " + clashRow.modelData.rightLabel + ")" }
                    Chip { text: I18n.tr("Chọn trái"); onClicked: win.replaceDocLines(root.target, D.resolveConflict(root.target.buf.lines, clashRow.modelData, "left")) }
                    Chip { visible: Array.isArray(clashRow.modelData.base); text: I18n.tr("Chọn gốc"); onClicked: win.replaceDocLines(root.target, D.resolveConflict(root.target.buf.lines, clashRow.modelData, "base")) }
                    Chip { text: I18n.tr("Chọn phải"); onClicked: win.replaceDocLines(root.target, D.resolveConflict(root.target.buf.lines, clashRow.modelData, "right")) }
                    Chip { text: I18n.tr("Chọn cả hai"); onClicked: win.replaceDocLines(root.target, D.resolveConflict(root.target.buf.lines, clashRow.modelData, "both")) }
                }
            }
        }
    }
}
