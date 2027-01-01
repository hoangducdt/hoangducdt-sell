import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB
import "../../../lib/wallpaper.js" as W
import "../../../lib/fuzzy.js" as Fz
import "../../../lib/viewer.js" as V
import "../../../lib/localsend.js" as LS
import "../../../lib/fileshare.js" as S
import "../../../lib/onedrivesell.js" as ODS
import "../../../lib/launcher.js" as L
import "../../../lib/clipboard.js" as C
import "../../../lib/fileops.js" as O
import "../../../lib/filepick.js" as P
import "../../../lib/filearchive.js" as A
import "../../../lib/proc.js" as Proc

FloatingWindow {
    id: win

    readonly property string home: FB.encode(Paths.home) || "/"
    readonly property var asked: V.args(k => Quickshell.env(k))
    readonly property string askedArchive: pick ? "" : asked.find(p => A.isArchive({ n: p })) || ""
    readonly property var given: asked.map(p => p === FB.TRASH ? pick ? "" : p : FB.encode(p === askedArchive ? p.slice(0, p.lastIndexOf("/")) || "/" : p)).filter(p => p !== "")
    readonly property var pick: P.request(Quickshell.env("SELL_PICK") || "")
    readonly property bool pickFolders: pick !== null && (pick.directory || pick.mode === "saveFiles")
    property bool freshDir: true
    property int lookId: -1
    property var lookPaths: []
    property var tabSet: FB.tabs(given[0] || home)
    property bool restored: false
    readonly property string here: FB.here(tabSet)
    readonly property bool inTrash: here === FB.TRASH
    readonly property bool previewing: preview && !inTrash
    function focusList(): void { if (inTrash) trashPane.focusList(); else view.focusView(); }
    property var entries: []
    property string shownDir: ""
    property int waiting: 0
    property string problem: ""
    property var thumbs: ({})
    property var made: ({})
    property bool hidden: false
    property string viewMode: "large"
    property bool ext: true
    property bool compact: false
    property var cols: FB.COLS
    property var kinds: ({})
    function learnKinds(list: var): void {
        if (mimeReader.running) return;
        const want = [];
        for (const e of list) if (e.m && !(e.m in kinds) && want.indexOf(e.m) < 0) want.push(e.m);
        if (!want.length) return;
        mimeReader.command = FB.mimeFilesArgv(want);
        mimeReader.running = true;
    }
    onEntriesChanged: learnKinds(entries)
    property var pickState: FB.NO_PICK
    readonly property var userConfig: { try { return JSON.parse(configStore.text()); } catch (e) { return {}; } }
    readonly property var status: FB.statusLine(shown, pickState)
    readonly property var cloudDrive: places.drives.find(d => d.kind === "cloud" && FB.inside(FB.realPath(here), d.path)) || null
    property var cloudSync: null
    onCloudDriveChanged: { cloudSync = null; if (cloudDrive) askCloud(); }
    function askCloud(): void { if (cloudDrive) helper.send(O.statusLine(helper.nextId++, FB.encode(cloudDrive.path))); }
    function cloudText(text: string): string { return I18n.tr(ODS.brand(text, cloudDrive ? cloudDrive.account : "onedrive")); }
    Timer { interval: 5000; repeat: true; running: win.cloudDrive !== null && win.visible; onTriggered: win.askCloud() }
    readonly property var viewKeys: [Qt.Key_1, Qt.Key_2, Qt.Key_3, Qt.Key_4, Qt.Key_5, Qt.Key_6, Qt.Key_Exclam, Qt.Key_At, Qt.Key_NumberSign, Qt.Key_Dollar, Qt.Key_Percent, Qt.Key_AsciiCircum]
    property bool preview: false
    property bool checkCopies: false
    property bool jobCard: true
    property var sort: ({ key: "name", desc: false })
    property string group: "none"
    property var pins: []
    property string note: ""
    readonly property var pickedOne: pickState.sel.length === 1 ? shown.find(e => e.p === pickState.sel[0]) || null : null
    readonly property var typeCmds: FB.typeCommands(pickedOne, W.kind).concat(O.rotateCommands(pickedOne)).concat(pick ? [] : A.commands(pickState.sel.map(p => shown.find(e => e.p === p))))
    function say(text: string): void { note = text; noteTimer.restart(); }
    readonly property bool narrow: width < 960
    property int thumbRound: 0
    property var dragged: []
    property string renaming: ""
    property string naming: ""
    property var templates: []
    readonly property string templatesDir: (places.places.find(x => x.key === "TEMPLATES") || {}).path ?? ""
    function newMenu(): void {
        const real = FB.realPath(templatesDir);
        if (!real) { dropMenu(O.newMenu([]), newButton); return; }
        tplReader.command = O.templatesArgv(real);
        tplReader.running = true;
    }
    function newFile(): void { renaming = ""; namingIn = here; naming = "file"; nameDialog.ask(I18n.tr("Tài liệu văn bản mới"), O.freshName(I18n.tr("Tài liệu mới") + ".txt", takenNames), "", takenNames, true); }
    property string wantPick: ""
    property string namingIn: ""
    property var toShow: FB.showList(Quickshell.env("SELL_SHOW") || "")
    readonly property var takenNames: entries.map(e => e.n)
    function targets(e: var): var { return e && pickState.sel.indexOf(e.p) < 0 ? [e.p] : pickState.sel.slice(); }
    function newFolder(): void { renaming = ""; namingIn = here; naming = "folder"; nameDialog.ask(I18n.tr("Thư mục mới"), O.freshName(I18n.tr("Thư mục mới"), takenNames), "", takenNames, false); }
    function renameOne(e: var): void {
        if (!e) return;
        renaming = e.p;
        const n = e.n;
        nameDialog.ask(I18n.tr("Đổi tên"), n, n, takenNames, !e.d);
    }
    function dropIn(urls: var, dir: string): void {
        if (dir === FB.TRASH) { fileJobs.trash(O.dropPlan(urls, "/", false).src, true); return; }
        fileJobs.drop(O.dropPlan(urls, dir, dragged.length > 0), dir);
    }
    function share(list: var): void {
        const files = S.sendable(shown.filter(x => list.indexOf(x.p) >= 0));
        if (files.length) shareDialog.open(files);
        else say(I18n.tr("Chọn tệp để chia sẻ (thư mục chưa gửi được)"));
    }
    function extractTo(list: var): void {
        if (dirPicker.running) return;
        dirPicker.list = list;
        dirPicker.command = Proc.run(A.pickArgv(Quickshell.shellDir, here, I18n.tr("Giải nén vào thư mục nào?"), I18n.tr("Giải nén")));
        dirPicker.running = true;
    }
    function write(key: string, e: var): void {
        if (inTrash) return;
        const list = targets(e);
        if (key === "paste") fileJobs.paste(here);
        else if (key === "undo") fileJobs.undo();
        else if (key === "newFolder") newFolder();
        else if (!list.length) return;
        else if (key === "cut") fileJobs.cut(list);
        else if (key === "copyItem") fileJobs.copy(list);
        else if (key === "trash") fileJobs.trash(list, true);
        else if (key === "share") share(list);
        else if (key === "keep" || key === "unkeep" || key === "free") fileJobs.cloud(key, list);
        else if (key === "linkView" || key === "linkEdit" || key === "web") fileJobs.link(key, list[0]);
        else if (key === "browseArchive") archiveDialog.openArchive(list[0], here);
        else if (key === "extractHere") fileJobs.extract(list, here, "");
        else if (key === "extractTo") extractTo(list);
        else if (key === "pack") packDialog.pack(list);
        else if (key === "rename") renameOne(e || shown.find(x => x.p === list[0]));
        else if (key === "rotateLeft" || key === "rotateRight") fileJobs.rotate(shown.filter(x => list.indexOf(x.p) >= 0 && O.rotatable(x)).map(x => x.p), key === "rotateLeft" ? "left" : "right", true);
    }
    function command(key: string, e: var): void {
        if (key !== "wallpaper") { write(key, e); return; }
        const p = e ? FB.realPath(e.p) : "";
        if (!p || job.running) return;
        if (key === "wallpaper") { job.ok = I18n.tr("Đã đặt làm hình nền"); job.command = V.shellArgv(Quickshell.shellDir, ["wallpaper", "set", p]); job.running = true; }
    }
    readonly property bool modal: shareDialog.visible || packDialog.visible || archiveDialog.visible || fileJobs.locked !== null || nameDialog.visible || fileJobs.clash !== null
    readonly property bool grouping: group !== "none" && viewMode === "details"
    readonly property var shown: {
        const list = FB.visible(pick ? entries.filter(e => P.shows(e, pick.filters[pickBar.filter] || null, pick)) : entries, nav.query, hidden, Fz.fold, sort);
        return grouping ? FB.grouped(list, group, { fold: Fz.fold, kinds, desc: sort.key === group ? sort.desc : undefined }) : list;
    }
    property var lastShown: []
    onShownChanged: { const k = FB.keepShown(pickState, lastShown, shown); lastShown = shown; if (k !== pickState) pickState = k; }
    function sortBy(key: string): void { sort = FB.nextSort(sort, key); }
    readonly property var info: FB.title(here, home)

    title: pick ? (pick.title || I18n.tr(P.heading(pick))) : (info.kind === "home" ? I18n.tr("Thư mục nhà") : info.kind === "trash" ? I18n.tr("Thùng rác") : info.kind === "root" ? I18n.tr("Máy tính này") : info.name) + " — " + I18n.tr("Tệp")
    implicitWidth: 1180
    implicitHeight: 760
    minimumSize: Qt.size(560, 360)
    color: Theme.colors.m3surfaceContainerLow

    function load(): void {
        problem = "";
        helper.watch(tabSet.tabs.map((_, i) => FB.here(tabSet, i)).filter(p => p !== FB.TRASH));
        if (inTrash) { waiting = -1; shownDir = here; trashCan.load(); return; }
        waiting = helper.list(here);
    }
    function set(next: var): void {
        if (next === null) { saving.stop(); save(); visible = false; Qt.quit(); return; }
        const was = here;
        tabSet = next;
        if (here !== was) { nav.query = ""; load(); }
    }
    function settings(): var { return { view: viewMode, ext, compact, cols, hidden, preview, check: checkCopies, card: jobCard, sort, group, pins }; }
    function picked(key: string): void {
        if (typeCmds.some(c => c.key === key)) { command(key, pickedOne); return; }
        if (key === "trash:open") { openTrashed(trashPane.chosen[0]); return; }
        if (key === "trash:restore") { trashTools.restore(); return; }
        if (key === "trash:purge") { trashTools.askPurge(); return; }
        if (key === "trash:all") { trashPane.pickAll(); return; }
        if (key === "new:folder") { newFolder(); return; }
        if (key === "new:file") { newFile(); return; }
        if (key.indexOf("tpl:") === 0) { fileJobs.place([key.slice(4)], here); return; }
        if (key.indexOf("filter:") === 0) { pickBar.filter = Number(key.slice(7)); return; }
        if (key === "pick:all") { pickState = FB.pickAll(shown); return; }
        if (key === "pick:none") { pickState = FB.pickNone(); return; }
        if (key === "pick:invert") { pickState = FB.pickInvert(pickState, shown); return; }
        if (key === "paste" || key === "undo") { write(key, null); return; }
        if (key === "reload") { step(key); return; }
        if (key === "menu:sort") { Qt.callLater(() => dropDown.show(FB.sortMenu(sort, group), dropDown.at)); return; }
        if (key === "menu:view") { Qt.callLater(() => dropDown.show(FB.viewMenu(settings()), dropDown.at)); return; }
        if (key.indexOf("place:") === 0) { places.run(key.slice(6), askedPlace); return; }
        const dir = FB.realPath(here);
        if (key === "terminal") { if (dir) Quickshell.execDetached(FB.unpicked(FB.inDirArgv(dir, [L.terminalOf(userConfig)]))); return; }
        if (key === "copydir") { if (dir) { const c = C.copyTextCmd(dir); Quickshell.execDetached({ command: c.command, environment: c.environment }); } return; }
        const st = FB.applyMenu(settings(), key);
        viewMode = st.view; ext = st.ext; compact = st.compact; hidden = st.hidden; preview = st.preview; checkCopies = st.check; sort = st.sort; group = st.group;
    }
    function openTrashed(e: var): void { if (e && !e.d) Quickshell.execDetached(FB.unpicked(["gio", "open", FB.uri(FB.encode(e.p))])); }
    TrashCan { id: trashCan; active: win.pick === null }
    Connections {
        target: trashCan
        function onFinished(what: string, ok: bool): void { win.say(!ok ? I18n.tr("Chưa làm được hết: %1").arg(trashCan.error) : what === "restore" ? I18n.tr("Đã khôi phục về chỗ cũ") : I18n.tr("Đã xoá hẳn")); }
    }
    property var askedPlace: null
    function placeMenu(place: var, at: point): void { askedPlace = place; dropDown.show(FB.placeMenu(place), at); }
    function folderMenu(at: point): void {
        const bad = problem !== "" || helper.failure !== "" || shownDir !== here;
        dropDown.show(FB.folderMenu({ bad, count: shown.length, picked: pickState.sel.length, undo: fileJobs.undos.length > 0 && !fileJobs.busy }), at);
    }
    function dropMenu(list: var, button: Item): void { dropDown.show(list, button.mapToItem(null, 0, button.height + 4)); }
    function save(): void { if (!pick) store.setText(FB.saveState(tabSet, settings())); }
    function answered(line: string): void { pickOut.setText(line); Qt.quit(); }
    function openTab(path: string): void { set(FB.openTab(tabSet, path)); }
    function go(path: string, newTab: bool): void { newTab ? openTab(path) : set(FB.go(tabSet, path)); }
    function step(how: string): void {
        if (how === "reload") { if (helper.failure !== "") helper.restart(); load(); }
        else set(how === "back" ? FB.back(tabSet) : how === "forward" ? FB.forward(tabSet) : FB.up(tabSet));
    }
    function opened(e: var, newTab: bool): void {
        if (e.d) go(e.p, newTab);
        else if (pick) { pickState = { sel: [e.p], anchor: -1 }; Qt.callLater(pick.mode === "save" ? pickBar.focusName : pickBar.accept); }
        else if (A.isArchive(e)) archiveDialog.openArchive(e.p, here);
        else if (!e.b) Quickshell.execDetached(FB.unpicked(["gio", "open", FB.uri(e.p)]));
    }
    onHereChanged: { entries = []; pickState = FB.NO_PICK; freshDir = true; }
    Component.onCompleted: {
        const st = FB.loadState(store.text(), home, given);
        tabSet = pick ? FB.tabs(pick.folder || given[0] || home) : st.tabSet;
        viewMode = st.view;
        ext = st.ext;
        compact = st.compact;
        cols = st.cols;
        hidden = st.hidden;
        preview = st.preview;
        checkCopies = st.check;
        jobPane.wanted = st.card;
        sort = st.sort;
        group = st.group;
        if (askedArchive) Qt.callLater(() => archiveDialog.openArchive(FB.encode(askedArchive), here));
        pins = st.pins;
        restored = true;
        load();
    }
    onTabSetChanged: if (restored) saving.restart()
    onViewModeChanged: if (restored) saving.restart()
    onExtChanged: if (restored) saving.restart()
    onCompactChanged: if (restored) saving.restart()
    onColsChanged: if (restored) saving.restart()
    onHiddenChanged: if (restored) saving.restart()
    onPreviewChanged: if (restored) saving.restart()
    onCheckCopiesChanged: if (restored) saving.restart()
    onJobCardChanged: if (restored) saving.restart()
    onGroupChanged: if (restored) saving.restart()
    onPinsChanged: if (restored) saving.restart()
    onSortChanged: if (restored) saving.restart()

    Timer {
        id: saving
        interval: 400
        onTriggered: win.save()
    }
    Process {
        id: job
        property string ok: ""
        onExited: code => win.say(code === 0 ? ok : I18n.tr("Shell không trả lời"))
    }
    Timer { id: noteTimer; interval: 2600; onTriggered: win.note = "" }
    Process {
        id: mimeReader
        stdout: StdioCollector {
            onStreamFinished: {
                win.kinds = Object.assign({}, win.kinds, FB.parseMimeFiles(text, I18n.lang));
                win.learnKinds(win.entries);
            }
        }
    }
    FileView {
        id: configStore
        path: Paths.configFile
        printErrors: false
    }
    Process {
        id: dirPicker
        property var list: []
        stdout: StdioCollector { onStreamFinished: { const to = A.pickedDir(text); if (to) fileJobs.extract(dirPicker.list, to, ""); } }
    }
    FileView {
        id: pickOut
        path: Quickshell.env("SELL_PICK_OUT") || ""
        blockWrites: true
        atomicWrites: true
        printErrors: false
    }
    FileView {
        id: store
        path: Paths.stateDir + "/files-tabs.json"
        blockLoading: true
        blockWrites: true
        printErrors: false
        atomicWrites: true
    }

    FilesHelper {
        id: helper
        onArchiveEvent: m => archiveDialog.hear(m)
        onCloudState: m => { if (win.cloudDrive) win.cloudSync = ODS.tray(ODS.fromStatus(m.status || {}), win.cloudDrive.account); }
        onListed: (id, dir, list, partial) => {
            if (id !== win.waiting) return;
            win.entries = FB.keepMarks(list, win.entries);
            win.shownDir = dir;
            if (partial) win.say(I18n.tr("Không đọc hết được thư mục này: danh sách có thể thiếu mục"));
            if (win.wantPick) {
                const i = list.findIndex(x => x.p === win.wantPick);
                if (i >= 0) { win.pickState = { sel: [win.wantPick], anchor: -1 }; view.stand(win.wantPick); win.wantPick = ""; }
            }
            if (win.toShow.length) {
                const there = win.toShow.filter(p => list.some(x => x.p === p));
                if (there.length) { win.pickState = { sel: there, anchor: -1 }; view.stand(there[0]); }
                if (!partial || there.length) win.toShow = [];
            }
            if (win.pickFolders && win.freshDir) Qt.callLater(() => win.pickState = FB.NO_PICK);
            win.freshDir = false;
        }
        onMarked: (id, marks) => { if (id === win.waiting) win.entries = FB.withMarks(win.entries, marks); }
        onFailed: (id, code) => {
            if (id === win.waiting) win.problem = code;
            if (id === win.lookId) { win.lookId = -1; pickBar.looked(win.lookPaths, []); }
        }
        onStatted: (id, kinds) => { if (id === win.lookId) { win.lookId = -1; pickBar.looked(win.lookPaths, kinds); } }
        onThumbMade: (path, file) => {
            if (!file) return;
            const e = win.entries.find(x => x.p === path);
            if (e) { const made = Object.assign({}, win.made); made[path] = FB.thumbStamp(e); win.made = made; }
            const t = Object.assign({}, win.thumbs);
            t[path] = file + "#" + (++win.thumbRound);
            win.thumbs = t;
        }
        onDirChanged: dir => { if (dir === win.here) { refresh.restart(); rethumb.restart(); } }
    }
    Timer { id: refresh; interval: 300; onTriggered: win.load() }
    Timer { id: rethumb; interval: 2500; onTriggered: win.load() }
    FileJobs {
        id: fileJobs
        backend: helper
        check: win.checkCopies
        front: statusBar.Window.active
        onSaid: text => win.say(text)
        onMade: path => { win.wantPick = path; refresh.restart(); }
        onTouched: { refresh.restart(); rethumb.restart(); }
    }
    Process {
        id: tplReader
        stdout: StdioCollector { onStreamFinished: { win.templates = O.parseTemplates(text, win.templatesDir, FB.natural); win.dropMenu(O.newMenu(win.templates), newButton); } }
    }
    Process {
        id: placeFinder
        running: true
        command: FB.placesArgv()
        stdout: StdioCollector { onStreamFinished: places.places = FB.places(text, win.home) }
    }

    Item {
        anchors.fill: parent
        focus: true
        FocusKeeper {
            id: keeper
            home: () => { if (!win.modal) win.focusList(); }
            Component.onCompleted: Qt.callLater(() => {
                const held = keeper.held;
                if (!win.modal && (!held || held.cursorPosition === undefined)) win.focusList();
            })
        }
        Keys.onPressed: e => {
            if (win.modal) return;
            const ctrl = e.modifiers & Qt.ControlModifier, alt = e.modifiers & Qt.AltModifier, shift = e.modifiers & Qt.ShiftModifier, k = e.key;
            if (win.inTrash && trashPane.key(e)) { e.accepted = true; return; }
            if (ctrl && shift && k === Qt.Key_N) { if (!win.inTrash) win.newFolder(); }
            else if (ctrl && k === Qt.Key_X) win.write("cut", null);
            else if (ctrl && k === Qt.Key_C) win.write("copyItem", null);
            else if (ctrl && k === Qt.Key_V) win.write("paste", null);
            else if (ctrl && k === Qt.Key_Z) { if (!e.isAutoRepeat) win.write("undo", null); }
            else if (k === Qt.Key_F2) win.write("rename", null);
            else if (k === Qt.Key_Delete) win.write("trash", null);
            else if (ctrl && k === Qt.Key_T) win.openTab(win.here);
            else if (ctrl && k === Qt.Key_W) win.set(FB.closeTab(win.tabSet, win.tabSet.current));
            else if (ctrl && (k === Qt.Key_Tab || k === Qt.Key_Backtab)) win.set(FB.activate(win.tabSet, (win.tabSet.current + (shift || k === Qt.Key_Backtab ? win.tabSet.tabs.length - 1 : 1)) % win.tabSet.tabs.length));
            else if (alt && k === Qt.Key_Left || k === Qt.Key_Backspace) win.step("back");
            else if (alt && k === Qt.Key_Right) win.step("forward");
            else if (alt && k === Qt.Key_Up) win.step("up");
            else if (k === Qt.Key_F5 || ctrl && k === Qt.Key_R) win.step("reload");
            else if (ctrl && k === Qt.Key_L || alt && k === Qt.Key_D) nav.editAddress();
            else if (ctrl && k === Qt.Key_F || k === Qt.Key_F3) nav.findHere();
            else if (ctrl && k === Qt.Key_H) win.hidden = !win.hidden;
            else if (alt && k === Qt.Key_P) win.preview = !win.preview;
            else if (ctrl && k === Qt.Key_A) win.pickState = FB.pickAll(win.shown);
            else if (k === Qt.Key_Escape && win.pickState.sel.length) win.pickState = FB.pickNone();
            else if (ctrl && shift && win.viewKeys.indexOf(k) >= 0) win.viewMode = ["xl", "large", "medium", "small", "list", "details"][win.viewKeys.indexOf(k) % 6];
            else if (ctrl && k >= Qt.Key_1 && k <= Qt.Key_8) win.set(FB.activate(win.tabSet, k - Qt.Key_1));
            else return;
            e.accepted = true;
        }

        TabStrip {
            id: strip
            enabled: !win.modal
            anchors { left: parent.left; right: parent.right; top: parent.top; leftMargin: Theme.spacing.small; rightMargin: Theme.spacing.small }
            tabSet: win.tabSet
            home: win.home
            onPicked: i => win.set(FB.activate(win.tabSet, i))
            onClosing: i => win.set(FB.closeTab(win.tabSet, i))
            onMoving: (from, to) => win.set(FB.moveTab(win.tabSet, from, to))
            onDropped: (urls, dir) => win.dropIn(urls, dir)
            special: places.special
            onAdding: win.openTab(win.home)
        }

        StyledRect {
            id: body
            enabled: !win.modal
            anchors { left: parent.left; right: parent.right; top: strip.bottom; bottom: parent.bottom }
            color: Theme.colors.m3surfaceContainer

            NavBar {
                id: nav
                onFinished: win.focusList()
                anchors { left: parent.left; right: parent.right; top: parent.top }
                tabSet: win.tabSet
                home: win.home
                onGoing: (path, newTab) => win.go(path, newTab)
                onStepping: how => win.step(how)
            }
            Row {
                id: tools
                visible: !win.inTrash
                anchors { left: parent.left; right: parent.right; top: nav.bottom; leftMargin: Theme.spacing.small }
                height: 40
                spacing: Theme.spacing.small
                ToolMenuButton { id: newButton; icon: "add_circle"; text: win.narrow ? "" : I18n.tr("Mới"); onClicked: win.newMenu() }
                Rectangle { anchors.verticalCenter: parent.verticalCenter; width: 1; height: 20; color: Theme.colors.m3outlineVariant }
                Repeater {
                    model: [["cut", "content_cut", I18n.tr("Cắt (Ctrl+X)"), true], ["copyItem", "file_copy", I18n.tr("Chép (Ctrl+C)"), true], ["paste", "content_paste", I18n.tr("Dán (Ctrl+V)"), false], ["rename", "drive_file_rename_outline", I18n.tr("Đổi tên (F2)"), true], ["share", "share", I18n.tr("Chia sẻ"), true], ["trash", "delete", I18n.tr("Xoá (Delete)"), true]]
                    IconButton {
                        required property var modelData
                        anchors.verticalCenter: parent.verticalCenter
                        icon: modelData[1]
                        tooltip: modelData[2]
                        enabled: modelData[3] ? win.pickState.sel.length > 0 && (modelData[0] !== "rename" || win.pickState.sel.length === 1) : fileJobs.canPaste
                        opacity: enabled ? 1 : 0.38
                        onClicked: win.write(modelData[0], null)
                    }
                }
                Rectangle { anchors.verticalCenter: parent.verticalCenter; width: 1; height: 20; color: Theme.colors.m3outlineVariant }
                ToolMenuButton { id: sortButton; icon: "swap_vert"; text: win.narrow ? "" : I18n.tr("Sắp xếp"); onClicked: win.dropMenu(FB.sortMenu(win.sort, win.group), sortButton) }
                ToolMenuButton { id: viewButton; icon: "view_list"; text: win.narrow ? "" : I18n.tr("Xem"); onClicked: win.dropMenu(FB.viewMenu(win.settings()), viewButton) }
                Rectangle { anchors.verticalCenter: parent.verticalCenter; width: 1; height: 20; color: Theme.colors.m3outlineVariant }
                ToolMenuButton { id: moreButton; icon: "more_horiz"; menu: false; onClicked: win.dropMenu((win.narrow && win.typeCmds.length ? win.typeCmds.map(c => ({ key: c.key, label: c.label, check: -1 })).concat([{ sep: true }]) : []).concat(FB.moreMenu(win.shown.length, win.pickState.sel.length)), moreButton) }
                Repeater {
                    model: win.narrow ? [] : win.typeCmds
                    ToolMenuButton {
                        required property var modelData
                        icon: modelData.icon
                        text: I18n.tr(modelData.label)
                        menu: false
                        onClicked: win.command(modelData.key, win.pickedOne)
                    }
                }
            }

            TrashTools {
                id: trashTools
                visible: win.inTrash
                pane: trashPane
                anchors { left: parent.left; top: nav.bottom; leftMargin: Theme.spacing.normal }
                height: tools.height
            }
            ToolMenuButton {
                visible: !win.inTrash
                anchors { right: parent.right; rightMargin: Theme.spacing.normal; verticalCenter: tools.verticalCenter }
                icon: "vertical_split"
                text: win.narrow ? "" : I18n.tr("Chi tiết")
                menu: false
                toggled: win.preview
                onClicked: win.preview = !win.preview
            }
            PickBar {
                id: pickBar
                visible: win.pick !== null
                anchors { left: parent.left; right: parent.right; bottom: statusBar.top; leftMargin: Theme.spacing.normal; rightMargin: Theme.spacing.small }
                height: visible ? implicitHeight : 0
                pick: win.pick
                here: win.here
                picked: win.entries.filter(e => win.pickState.sel.indexOf(e.p) >= 0)
                onGoing: path => win.go(path, false)
                onLookUp: paths => { win.lookPaths = paths; win.lookId = helper.lstat(paths); }
                onAccepted: line => win.answered(line)
                onCancelled: Qt.quit()
                onFiltering: button => win.dropMenu(win.pick.filters.map((f, i) => ({ key: "filter:" + i, text: f.name, check: i === pickBar.filter, radio: true })), button)
            }
            Item {
                id: statusBar
                anchors { left: parent.left; right: parent.right; bottom: parent.bottom; leftMargin: Theme.spacing.normal; rightMargin: Theme.spacing.small }
                height: 30
                StyledText {
                    anchors.verticalCenter: parent.verticalCenter
                    size: "small"
                    color: Theme.colors.m3onSurfaceVariant
                    text: win.note !== "" ? win.note : win.inTrash ? trashPane.status : win.shownDir !== win.here ? "" : I18n.tr("%1 mục").arg(win.status.count)
                        + (win.status.picked ? "   |   " + I18n.tr("%1 mục đã chọn").arg(win.status.picked) + (win.status.bytes ? "  " + LS.sizeText(win.status.bytes) : "") : "")
                }
                Row {
                    anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                    spacing: Theme.spacing.small
                    StyledText {
                        visible: fileJobs.busy && !jobPane.shown
                        anchors.verticalCenter: parent.verticalCenter
                        text: I18n.tr("Đang làm…")
                        size: "small"
                        marquee: false
                        color: Theme.colors.m3onSurfaceVariant
                    }
                    Row {
                        visible: win.cloudSync !== null && !fileJobs.busy
                        anchors.verticalCenter: parent.verticalCenter
                        spacing: 4
                        MaterialIcon { anchors.verticalCenter: parent.verticalCenter; icon: win.cloudSync ? win.cloudSync.icon : ""; font.pixelSize: 16; color: win.cloudSync && win.cloudSync.error ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant }
                        StyledText {
                            anchors.verticalCenter: parent.verticalCenter
                            width: Math.min(implicitWidth, 260)
                            text: win.cloudSync ? win.cloudText(win.cloudSync.label) + (win.cloudSync.text ? " · " + win.cloudSync.text : "") : ""
                            size: "small"
                            elide: Text.ElideRight
                            marquee: false
                            color: win.cloudSync && win.cloudSync.error ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                        }
                    }
                    IconButton { visible: !win.inTrash; icon: "view_list"; iconSize: 16; tooltip: I18n.tr("Chi tiết"); toggled: win.viewMode === "details"; onClicked: win.viewMode = "details" }
                    IconButton { visible: !win.inTrash; icon: "grid_view"; iconSize: 16; tooltip: I18n.tr("Biểu tượng lớn"); toggled: win.viewMode === "large"; onClicked: win.viewMode = "large" }
                }
            }
            StyledRect {
                id: content
                anchors { left: parent.left; right: parent.right; top: tools.bottom; bottom: win.pick ? pickBar.top : statusBar.top; margins: Theme.spacing.small; bottomMargin: 0 }
                radius: Theme.rounding.normal
                color: Theme.colors.m3surface

                PlacesBar {
                    id: places
                    anchors { left: parent.left; top: parent.top; bottom: parent.bottom }
                    here: win.here
                    home: win.home
                    pins: win.pins
                    hidden: win.hidden
                    can: win.pick === null ? trashCan : null
                    onGoing: (path, newTab) => win.go(path, newTab)
                    onMenu: (place, at) => win.placeMenu(place, at)
                    onUnpinning: path => win.pins = FB.togglePin(win.pins, path)
                    onDropped: (urls, dir) => win.dropIn(urls, dir)
                    onSaid: text => win.say(text)
                    onEjected: (path, name) => { if (FB.inside(FB.realPath(win.here), path)) win.go(win.home, false); win.say(I18n.tr("Đã tháo %1, có thể rút ra").arg(name)); }
                }
                Rectangle { anchors { left: places.right; top: parent.top; bottom: parent.bottom; topMargin: Theme.spacing.normal; bottomMargin: Theme.spacing.normal } width: 1; color: Theme.colors.m3outlineVariant }
                Rectangle { visible: win.previewing; anchors { right: previewPane.left; top: parent.top; bottom: parent.bottom; topMargin: Theme.spacing.normal; bottomMargin: Theme.spacing.normal } width: 1; color: Theme.colors.m3outlineVariant }
                PreviewPane {
                    id: previewPane
                    visible: win.previewing
                    anchors { right: parent.right; top: parent.top; bottom: parent.bottom }
                    width: Math.min(360, parent.width * 0.32)
                    entry: win.preview ? view.currentEntry : null
                    special: places.special
                    kinds: win.kinds
                }
                EntryView {
                    id: view
                    visible: !win.inTrash
                    anchors { left: places.right; right: win.preview ? previewPane.left : parent.right; top: parent.top; bottom: parent.bottom; leftMargin: 1; rightMargin: win.preview ? 1 : 0 }
                    entries: win.shown
                    grouped: win.grouping
                    thumbs: win.thumbs
                    made: win.made
                    onWantThumbs: list => helper.thumbs(list)
                    onDragging: paths => win.dragged = paths
                    onDropped: (urls, dir) => win.dropIn(urls, dir || win.here)
                    covered: entryMenu.visible || dropDown.visible || win.modal
                    mode: win.viewMode
                    ext: win.ext
                    compact: win.compact
                    special: places.special
                    sort: win.sort
                    onSorting: key => win.sortBy(key)
                    onOpened: (e, newTab) => win.opened(e, newTab)
                    onMenu: (e, p) => { const list = win.targets(e); entryMenu.group = win.shown.filter(x => list.indexOf(x.p) >= 0); entryMenu.show(e, p); }
                    onBlankMenu: p => win.folderMenu(p)
                    pickState: win.pickState
                    cols: win.cols
                    kinds: win.kinds
                    onResized: next => win.cols = next
                    onPicking: (i, how) => win.pickState = FB.pick(win.pickState, win.shown, i, how)
                    onBoxed: (indices, add, base) => win.pickState = FB.boxPick(base, win.shown, indices, add)
                    onCleared: win.pickState = FB.pickNone()
                }
                TrashPane {
                    id: trashPane
                    can: trashCan
                    visible: win.inTrash
                    anchors { left: places.right; right: parent.right; top: parent.top; bottom: parent.bottom; leftMargin: 1 }
                    query: nav.query
                    onMenu: at => dropDown.show(FB.trashMenu(chosen, shown.length), at)
                    onOpened: e => win.openTrashed(e)
                    onPurging: trashTools.askPurge()
                    onDropped: (urls, dir) => win.dropIn(urls, dir)
                }
                StyledText {
                    id: opening
                    property bool late: false
                    readonly property bool waiting: win.shownDir !== win.here && win.problem === "" && helper.failure === ""
                    onWaitingChanged: late = false
                    Timer { interval: 400; running: opening.waiting; onTriggered: opening.late = true }
                    anchors.centerIn: view
                    visible: waiting && late && win.shown.length === 0
                    text: I18n.tr("Đang mở…")
                    color: Theme.colors.m3onSurfaceVariant
                }
                Column {
                    anchors.centerIn: view
                    spacing: Theme.spacing.normal
                    visible: !win.inTrash && (win.problem !== "" || helper.failure !== "" || (win.shownDir === win.here && win.shown.length === 0))
                    MaterialIcon {
                        anchors.horizontalCenter: parent.horizontalCenter
                        icon: helper.failure || win.problem ? "error" : nav.query ? "search_off" : "folder_open"
                        font.pixelSize: 56
                        color: Theme.colors.m3outline
                    }
                    StyledText {
                        anchors.horizontalCenter: parent.horizontalCenter
                        width: Math.min(implicitWidth, view.width - Theme.spacing.large * 2)
                        wrapMode: Text.Wrap
                        horizontalAlignment: Text.AlignHCenter
                        color: Theme.colors.m3onSurfaceVariant
                        text: helper.failure || (win.problem === "denied" ? I18n.tr("Không có quyền mở thư mục này")
                            : win.problem === "missing" || win.problem === "notdir" ? I18n.tr("Thư mục không còn")
                            : win.problem === "device" ? I18n.tr("Ổ chứa thư mục không phản hồi")
                            : win.problem ? I18n.tr("Không mở được thư mục") + " (" + win.problem + ")"
                            : nav.query ? I18n.tr("Không có mục nào khớp") : I18n.tr("Thư mục trống"))
                    }
                    Chip { visible: helper.failure !== ""; anchors.horizontalCenter: parent.horizontalCenter; icon: "refresh"; text: I18n.tr("Thử lại"); onClicked: win.step("reload") }
                }
            }
        }
    }
    EntryMenu {
        id: entryMenu
        z: 10
        pins: win.pins
        onOpened: (e, newTab) => win.opened(e, newTab)
        onPinning: path => win.pins = FB.togglePin(win.pins, path)
        onCommanding: (key, e) => win.command(key, e)
        onClosed: win.focusList()
    }
    NameDialog {
        id: nameDialog
        onAccepted: name => { if (win.renaming) fileJobs.rename(win.renaming, name); else if (win.naming === "file") fileJobs.touch(win.namingIn, name); else fileJobs.mkdir(win.namingIn, name); }
        onClosed: win.focusList()
    }
    PackDialog {
        id: packDialog
        property var list: []
        property string dir: ""
        function pack(paths: var): void {
            list = paths;
            dir = win.here;
            const chosen = win.shown.filter(e => paths.indexOf(e.p) >= 0).map(e => ({ name: e.n, d: e.d }));
            ask(A.firstName(chosen, FB.shown(win.here.slice(win.here.lastIndexOf("/") + 1)), I18n.tr("Tệp nén")), paths.length, win.takenNames);
        }
        onAccepted: (name, ext, secret, opts) => fileJobs.pack(list, dir, name, ext, secret, opts)
        onClosed: win.focusList()
    }
    ArchiveDialog {
        id: archiveDialog
        backend: helper
        onClosed: win.focusList()
        onOpenAsked: path => Quickshell.execDetached(FB.unpicked(["gio", "open", FB.uri(path)]))
        onFolderAsked: path => win.go(path, false)
    }
    SecretDialog {
        locked: fileJobs.locked
        onAnswered: secret => { fileJobs.unlock(secret); if (!fileJobs.locked) win.focusList(); }
        onClosed: { fileJobs.unlock(""); if (!fileJobs.locked) win.focusList(); }
    }
    ShareDialog {
        id: shareDialog
        onSaid: text => win.say(text)
        onClosed: win.focusList()
    }
    JobStack {
        id: jobPane
        enabled: !win.modal
        anchors { right: parent.right; bottom: parent.bottom; rightMargin: Theme.spacing.large; bottomMargin: statusBar.height + Theme.spacing.large }
        width: Math.min(400, parent.width - Theme.spacing.large * 2)
        height: Math.min(contentHeight, parent.height * 0.6)
        jobs: fileJobs
        home: win.home
        onWantedChanged: win.jobCard = wanted
    }
    ClashDialog {
        clash: fileJobs.clash
        thumbs: win.thumbs
        home: win.home
        onWantThumbs: list => helper.thumbs(list)
        onAnswered: (how, all) => fileJobs.answer(how, all)
        onDone: win.focusList()
    }
    DropMenu {
        id: dropDown
        z: 10
        onPicked: key => win.picked(key)
        onClosed: win.focusList()
    }
}
