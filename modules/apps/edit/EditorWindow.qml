import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/viewer.js" as V
import "../../../lib/textbuf.js" as T
import "../../../lib/editor.js" as E
import "../../../lib/proc.js" as Proc

FloatingWindow {
    id: win

    readonly property var given: V.args(k => Quickshell.env(k))
    readonly property string io: Quickshell.shellPath("scripts/edit-io.sh")
    property var docs: []
    property int current: 0
    property bool split: false
    property bool loaded: false
    property bool leaving: false
    property string note: ""
    property var toClose: null
    readonly property var doc: docs[current] ?? null
    readonly property var view: right.item && right.item.active ? right.item : leftView.item
    readonly property var reasons: ({ changed: I18n.tr("Tệp đã đổi bên ngoài, chưa ghi đè"), binary: I18n.tr("Đây không phải tệp văn bản"), large: I18n.tr("Tệp quá lớn (trên 256 MB)"),
        denied: I18n.tr("Không có quyền đọc hoặc ghi ở đây"), folder: I18n.tr("Đây không phải một tệp"), letters: I18n.tr("Bảng mã này thiếu vài ký tự trong tệp, chưa lưu"), failed: I18n.tr("Không ghi được") })
    signal done()

    title: (doc && doc.changed ? "● " : "") + (doc ? nameOf(doc) : "") + " — " + I18n.tr("Trình soạn thảo")
    implicitWidth: 1100
    implicitHeight: 760
    minimumSize: Qt.size(480, 320)
    color: Theme.colors.m3surface

    function nameOf(d: var): string { return d.file ? E.nameOf(d.file) : I18n.tr("Chưa đặt tên") + " " + d.number; }
    function say(text: string): void { note = text; noteTimer.restart(); }
    function make(): var {
        const d = maker.createObject(win);
        d.saved.connect(() => { win.keep(); if (win.toClose === d) win.drop(d); else win.say(I18n.tr("Đã lưu")); });
        d.refused.connect(why => win.refuse(d, why));
        d.kepting.connect(() => { win.keep(); win.leave(); });
        return d;
    }
    function refuse(d: var, why: string): void {
        if (toClose === d) toClose = null;
        say(nameOf(d) + ": " + (reasons[why] ?? reasons.failed));
        if (!d.ready) drop(d);
        if (leaving) { leaving = false; visible = true; }
    }
    function add(): void {
        const d = make();
        d.key = E.freshId(docs.map(x => x.key), Date.now());
        d.number = E.freshNumber(docs.filter(x => !x.file).map(x => x.number));
        docs = docs.concat(d);
        current = docs.length - 1;
        d.blank();
        focusView();
    }
    function openFile(path: string): void {
        const i = docs.findIndex(d => d.file === path);
        if (i >= 0) { current = i; focusView(); return; }
        const d = make(), old = doc;
        d.key = E.freshId(docs.map(x => x.key), Date.now());
        d.file = path;
        docs = docs.concat(d);
        current = docs.length - 1;
        keep();
        d.open();
        if (old && !old.file && !old.changed && old.ready && T.text(old.buf) === "") drop(old);
        focusView();
    }
    function drop(d: var): void {
        const i = docs.indexOf(d);
        if (i < 0) return;
        if (toClose === d) toClose = null;
        current = E.afterClose(current, i, docs.length);
        docs = docs.filter(x => x !== d);
        d.forget();
        d.destroy();
        if (!docs.length) add();
        keep();
        focusView();
    }
    function close(i: int): void {
        const d = docs[i];
        if (!d) return;
        if (!d.changed) { drop(d); return; }
        current = i;
        toClose = d;
        closer.ask(nameOf(d));
    }
    function save(d: var, force: bool): void {
        if (!d) return;
        if (!d.file) { saveAs(d); return; }
        d.save("", force);
    }
    function saveAs(d: var): void {
        if (!d) return;
        const start = d.file || Paths.home + "/" + nameOf(d) + ".txt";
        FilePicker.pick({ title: I18n.tr("Lưu thành"), start, save: true }, p => {
            if (!p) { if (win.toClose === d) win.toClose = null; return; }
            if (win.docs.some(x => x !== d && x.file === p)) { win.toClose = null; win.say(I18n.tr("Tệp này đang mở ở tab khác")); return; }
            d.save(p, false);
        });
    }
    function choose(): void {
        FilePicker.pick({ title: I18n.tr("Mở tệp"), start: doc && doc.file ? E.dirOf(doc.file) + "/" : "" }, p => { if (p) win.openFile(p); });
    }
    function focusView(): void { Qt.callLater(() => { if (leftView.item && !closer.open) leftView.item.forceActiveFocus(); }); }
    function keep(): void { if (loaded) sessionTimer.restart(); }
    function sessionText(): string {
        const list = docs.filter(d => d.file || d.kept || d.changed || d.busy);
        return E.writeSession(list.map(d => ({ id: d.key, file: d.file, number: d.number, enc: d.enc, bom: d.bom, stamp: d.stamp, marks: d.buf.marks, views: d.views })), Math.max(0, list.indexOf(doc)), split);
    }
    function leave(): void {
        if (!leaving) return;
        if (docs.some(d => d.busy)) return;
        sessionTimer.stop();
        if (sessionWriter.going) return;
        sessionWriter.last = true;
        sessionWriter.go();
    }
    function quit(): void {
        if (leaving) return;
        leaving = true;
        visible = false;
        for (const d of docs) d.flush();
        leave();
    }
    function start(saved: string): void {
        const s = E.readStart(saved);
        const list = [];
        for (const t of s.tabs) { const d = make(); list.push(d); d.key = t.id; }
        docs = list;
        for (let i = 0; i < s.tabs.length; i++) list[i].restore(s.tabs[i], s.drafts.indexOf(s.tabs[i].id) >= 0);
        current = s.current;
        split = s.split;
        for (const p of given) openFile(p);
        if (!docs.length) add();
        loaded = true;
        keep();
        focusView();
    }

    onClosed: quit()
    onCurrentChanged: keep()
    onSplitChanged: keep()

    Component { id: maker; EditDoc {} }
    Process {
        running: true
        command: Proc.run([win.io, "start"])
        stdout: StdioCollector { onStreamFinished: win.start(text) }
    }
    Timer { id: sessionTimer; interval: 800; onTriggered: { if (sessionWriter.going) restart(); else sessionWriter.go(); } }
    Process {
        id: sessionWriter
        property bool last: false
        property bool going: false
        function go(): void { going = true; command = [win.io, "keep", "session.json"]; stdinEnabled = true; running = true; }
        onStarted: { write(win.sessionText()); stdinEnabled = false; }
        onExited: { going = false; if (last) win.done(); else win.leave(); }
    }
    Timer { id: noteTimer; interval: 4000; onTriggered: win.note = "" }
    Timer { interval: 8000; running: win.leaving; onTriggered: win.done() }
    IpcHandler {
        target: "editor"
        function openFile(path: string): string { if (win.leaving || !win.loaded || path[0] !== "/") return "no"; win.openFile(path); return "ok"; }
        function raise(): string { if (win.leaving) return "no"; raiser.running = true; return "ok"; }
        function state(): string {
            const v = win.view;
            return JSON.stringify({ tabs: win.docs.map(d => ({ name: win.nameOf(d), changed: d.changed, kept: d.kept, outside: d.outside, enc: d.enc, lines: d.buf.lines.length })), current: win.current, split: win.split, carets: v ? v.carets.map(k => [k.h.l, k.h.c]) : [], top: v ? v.topLine : 0, note: win.note });
        }
    }
    Process {
        id: raiser
        command: Proc.run(["niri", "msg", "--json", "windows"])
        stdout: StdioCollector {
            onStreamFinished: {
                try {
                    const w = JSON.parse(text).find(x => x.app_id === "dev.hoangducdt.sell.edit");
                    if (w) Quickshell.execDetached(["niri", "msg", "action", "focus-window", "--id", String(w.id)]);
                } catch (e) { console.warn("niri:", e); }
            }
        }
    }

    Item {
        anchors.fill: parent
        Keys.onPressed: e => {
            const ctrl = !!(e.modifiers & Qt.ControlModifier), shift = !!(e.modifiers & Qt.ShiftModifier), k = e.key;
            if (!ctrl || closer.open) return;
            e.accepted = true;
            if (k === Qt.Key_S) shift ? win.saveAs(win.doc) : win.save(win.doc, false);
            else if (k === Qt.Key_O) win.choose();
            else if (k === Qt.Key_N || k === Qt.Key_T) win.add();
            else if (k === Qt.Key_W) win.close(win.current);
            else if (k === Qt.Key_Q) win.quit();
            else if (k === Qt.Key_Backslash) win.split = !win.split;
            else if (k === Qt.Key_Tab || k === Qt.Key_Backtab) win.current = (win.current + (k === Qt.Key_Tab ? 1 : win.docs.length - 1)) % win.docs.length;
            else if (k >= Qt.Key_1 && k <= Qt.Key_9) win.current = Math.min(win.docs.length - 1, k - Qt.Key_1);
            else e.accepted = false;
        }

        EditTabs {
            id: tabs
            anchors { left: parent.left; right: parent.right; top: parent.top; leftMargin: Theme.spacing.small; rightMargin: Theme.spacing.small }
            docs: win.docs
            current: win.current
            onPicked: i => { win.current = i; win.focusView(); }
            onClosing: i => win.close(i)
            onAdding: win.add()
            onMoving: (from, to) => { const c = E.movedCurrent(win.current, from, to); win.docs = E.moved(win.docs, from, to); win.current = c; win.keep(); }
        }
        StyledRect {
            id: tools
            anchors { left: parent.left; right: parent.right; top: tabs.bottom }
            height: 44
            radius: 0
            color: Theme.colors.m3surfaceContainer
            Row {
                anchors { left: parent.left; leftMargin: Theme.padding.normal; verticalCenter: parent.verticalCenter }
                spacing: Theme.spacing.small
                IconButton { icon: "folder_open"; tooltip: I18n.tr("Mở tệp"); onClicked: win.choose() }
                IconButton { icon: "save"; tooltip: I18n.tr("Lưu"); disabled: !win.doc || !win.doc.changed; onClicked: win.save(win.doc, false) }
                IconButton { icon: "save_as"; tooltip: I18n.tr("Lưu thành"); onClicked: win.saveAs(win.doc) }
                IconButton { icon: "undo"; tooltip: I18n.tr("Hoàn tác"); disabled: !win.doc || !win.doc.live.buf.undo.length; onClicked: win.view.undo() }
                IconButton { icon: "redo"; tooltip: I18n.tr("Làm lại"); disabled: !win.doc || !win.doc.live.buf.redo.length; onClicked: win.view.redo() }
                IconButton { icon: "bookmark"; tooltip: I18n.tr("Đánh dấu dòng"); onClicked: win.view.mark(win.view.main.h.l) }
                IconButton { icon: "splitscreen_right"; tooltip: I18n.tr("Chia đôi"); toggled: win.split; onClicked: win.split = !win.split }
            }
        }
        StyledRect {
            id: banner
            anchors { left: parent.left; right: parent.right; top: tools.bottom }
            visible: !!win.doc && win.doc.outside
            height: visible ? 44 : 0
            radius: 0
            color: Theme.colors.m3errorContainer
            StyledText {
                anchors { left: parent.left; right: bannerButtons.left; leftMargin: Theme.padding.large; verticalCenter: parent.verticalCenter }
                text: I18n.tr("Tệp đã đổi hoặc bị xoá bên ngoài trong khi bạn đang sửa.")
                color: Theme.colors.m3onErrorContainer
            }
            Row {
                id: bannerButtons
                anchors { right: parent.right; rightMargin: Theme.padding.normal; verticalCenter: parent.verticalCenter }
                spacing: Theme.spacing.small
                Chip { text: I18n.tr("Nạp lại"); onClicked: win.doc.reload() }
                Chip { text: I18n.tr("Giữ bản đang mở"); selected: true; onClicked: win.doc.keepMine() }
            }
        }
        Item {
            id: body
            anchors { left: parent.left; right: parent.right; top: banner.visible ? banner.bottom : tools.bottom; bottom: status.top }
            Loader {
                id: leftView
                active: !!win.doc
                width: win.split ? Math.floor((parent.width - 1) / 2) : parent.width
                height: parent.height
                focus: true
                sourceComponent: EditView { doc: win.doc; side: 0; focus: true }
            }
            Rectangle { visible: win.split; x: leftView.width; width: 1; height: parent.height; color: Theme.colors.m3outlineVariant }
            Loader {
                id: right
                active: win.split && !!win.doc
                x: leftView.width + 1
                width: parent.width - x
                height: parent.height
                sourceComponent: EditView { doc: win.doc; side: 1 }
            }
        }
        StyledRect {
            id: status
            anchors { left: parent.left; right: parent.right; bottom: parent.bottom }
            height: 28
            radius: 0
            color: Theme.colors.m3surfaceContainer
            StyledText {
                anchors { left: parent.left; leftMargin: Theme.padding.large; right: facts.left; verticalCenter: parent.verticalCenter }
                size: "small"
                color: win.note ? Theme.colors.m3onSurface : Theme.colors.m3onSurfaceVariant
                text: win.note || (win.doc && win.doc.file ? (win.doc.file.startsWith(Paths.home + "/") ? "~" + win.doc.file.slice(Paths.home.length) : win.doc.file) : "")
                elide: Text.ElideMiddle
            }
            Row {
                id: facts
                anchors { right: parent.right; rightMargin: Theme.padding.large; verticalCenter: parent.verticalCenter }
                spacing: Theme.spacing.large
                Repeater {
                    model: {
                        const d = win.doc, v = win.view;
                        if (!d || !v) return [];
                        const h = v.main.h;
                        return [d.writable ? "" : I18n.tr("Chỉ đọc"), v.carets.length > 1 ? v.carets.length + " " + I18n.tr("con trỏ") : "", I18n.tr("Dòng") + " " + (h.l + 1) + ", " + I18n.tr("cột") + " " + (h.c + 1),
                            d.live.buf.lines.length + " " + I18n.tr("dòng"), E.eolName(d.live.buf.eol), E.encName(d.enc, d.bom)].filter(x => x);
                    }
                    StyledText { required property string modelData; text: modelData; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                }
            }
        }
        CloseDialog {
            id: closer
            onAnswered: what => {
                const d = win.toClose;
                if (what === "save") win.save(d, false);
                else { win.toClose = null; if (what === "drop" && d) win.drop(d); }
                win.focusView();
            }
        }
    }
}
