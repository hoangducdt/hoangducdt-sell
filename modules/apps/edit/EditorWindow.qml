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
import "../../../lib/editcmds.js" as C
import "../../../lib/editlang.js" as L
import "../../../lib/edittools.js" as X
import "../../../lib/editdiff.js" as D

FloatingWindow {
    id: win

    readonly property var given: V.args(k => Quickshell.env(k))
    readonly property string io: Quickshell.shellPath("scripts/edit-io.sh")
    property var docs: []
    property var keys: ["", ""]
    property int pane: 0
    property bool split: false
    property var options: E.options(null)
    property var macro: []
    property bool recording: false
    property bool playing: false
    property var pair: null
    property var differences: []
    readonly property var leftDoc: docOf(keys[0]) ?? docs[0] ?? null
    readonly property var rightDoc: docOf(keys[1]) ?? leftDoc
    readonly property int current: docs.indexOf(doc)
    property bool loaded: false
    property bool leaving: false
    property string note: ""
    property var toClose: null
    property var jump: null
    readonly property var doc: split && pane === 1 ? rightDoc : leftDoc
    readonly property var view: split && pane === 1 && right.item ? right.item : leftView.item
    readonly property var reasons: ({ changed: I18n.tr("Tệp đã đổi bên ngoài, chưa ghi đè"), binary: I18n.tr("Đây không phải tệp văn bản"), large: I18n.tr("Tệp quá lớn (trên 256 MB)"),
        denied: I18n.tr("Không có quyền đọc hoặc ghi ở đây"), folder: I18n.tr("Đây không phải một tệp"), letters: I18n.tr("Bảng mã này không hợp với chữ trong tệp"), failed: I18n.tr("Không ghi được"), draft: I18n.tr("Không đọc được bản chưa lưu") })
    signal done()

    title: (doc && doc.changed ? "● " : "") + (doc ? nameOf(doc) : "") + " — " + I18n.tr("Trình soạn thảo")
    implicitWidth: 1100
    implicitHeight: 760
    minimumSize: Qt.size(480, 320)
    color: Theme.colors.m3surface

    function nameOf(d: var): string { return d.file ? E.nameOf(d.file) : I18n.tr("Chưa đặt tên") + " " + d.number; }
    function docOf(key: string): var { return key ? docs.find(d => d.key === key) ?? null : null; }
    function pick(i: int): void {
        const d = docs[i];
        if (!d) return;
        keys = pane === 1 && split && keys[1] ? [keys[0], d.key] : [d.key, keys[1]];
        keep();
    }
    function option(name: string, value: var): void { const o = Object.assign({}, options); o[name] = value; options = E.options(o); keep(); }
    function say(text: string): void { note = text; noteTimer.restart(); }
    function make(): var {
        const d = maker.createObject(win);
        d.saved.connect(() => { win.keep(); if (win.toClose !== d) win.say(I18n.tr("Đã lưu")); else if (d.changed) win.close(win.docs.indexOf(d)); else win.drop(d); });
        d.refused.connect(why => win.refuse(d, why));
        d.readyChanged.connect(() => Qt.callLater(win.jumpNow));
        d.kepting.connect(() => { win.keep(); win.leave(); });
        return d;
    }
    function refuse(d: var, why: string): void {
        if (toClose === d) toClose = null;
        say(nameOf(d) + ": " + (reasons[why] ?? reasons.failed));
        if (!d.ready && !(why === "draft" && d.file)) drop(d);
        if (leaving) { leaving = false; visible = true; }
    }
    function jumpNow(): void {
        const j = jump, d = doc;
        if (!j || !d || d.file !== j.path || !d.ready || !view || !view.act) return;
        jump = null;
        view.select({ a: { l: j.line, c: 0 }, b: { l: j.line, c: 0 } });
        view.act("seek:", [j.query.text, j.query, false]);
        focusView();
    }
    function add(): void {
        const d = make();
        d.key = E.freshId(docs.map(x => x.key), Date.now());
        d.number = E.freshNumber(docs.filter(x => !x.file).map(x => x.number));
        docs = docs.concat(d);
        pick(docs.length - 1);
        d.blank();
        focusView();
    }
    function openFile(path: string): void {
        const i = docs.findIndex(d => d.file === path);
        if (i >= 0) { pick(i); focusView(); return; }
        const d = make(), old = doc;
        d.key = E.freshId(docs.map(x => x.key), Date.now());
        d.file = path;
        docs = docs.concat(d);
        pick(docs.length - 1);
        keep();
        d.open();
        if (old && !old.file && !old.changed && old.ready && T.text(old.buf) === "") drop(old);
        focusView();
    }
    function drop(d: var): void {
        const i = docs.indexOf(d);
        if (i < 0) return;
        if (toClose === d) toClose = null;
        const rest = docs.filter(x => x !== d), near = rest[Math.min(i, rest.length - 1)]?.key ?? "";
        if (pair && pair.indexOf(d.key) >= 0) stopCompare();
        const now = keys.slice();
        docs = rest;
        keys = [now[0] === d.key ? near : now[0], now[1] === d.key ? "" : now[1]];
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
        pick(i);
        toClose = d;
        closer.ask(nameOf(d));
    }
    function save(d: var, force: bool): void {
        if (!d) return;
        if (d.hex) return;
        if (!d.file) { saveAs(d); return; }
        d.save("", force);
    }
    function saveAs(d: var): void {
        if (!d || d.hex) return;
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
    function focusView(): void { Qt.callLater(() => { if (closer.open || picker.open) return; const it = win.split && win.pane === 1 && right.item ? right.item : leftView.item; if (it) it.forceActiveFocus(); }); }
    function keep(): void { if (loaded) sessionTimer.restart(); }
    function sessionText(): string {
        const list = docs.filter(d => d.file || d.kept || d.changed || d.busy);
        return E.writeSession(list.map(d => ({ id: d.key, file: d.file, number: d.number, enc: d.enc, bom: d.bom, stamp: d.stamp, lang: d.chosenLang, marks: d.buf.marks, views: d.views })), Math.max(0, list.indexOf(leftDoc)), split, { options, macro, right: list.indexOf(docOf(keys[1])), pane });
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
        options = s.options;
        macro = s.macro;
        split = s.split;
        if (list.length) keys = [list[s.current].key, list[s.right]?.key ?? ""];
        pane = s.pane;
        for (const p of given) openFile(p);
        if (!docs.length) add();
        loaded = true;
        keep();
        focusView();
    }

    function compare(): void {
        const mine = doc, items = docs.filter(d => d !== mine && !d.hex).map(d => ({ name: nameOf(d), hint: E.dirOf(d.file), key: d.key }));
        picker.pick(I18n.tr("So sánh với…"), items.concat({ name: I18n.tr("Mở tệp"), hint: "", key: "" }), c => {
            if (!c) return;
            if (c.key) { startCompare(mine.key, c.key); return; }
            FilePicker.pick({ title: I18n.tr("Mở tệp"), start: mine.file ? E.dirOf(mine.file) + "/" : "" }, p => { if (!p) return; win.openFile(p); const d = win.docs.find(x => x.file === p); if (d && d !== mine) win.startCompare(mine.key, d.key); });
        });
    }
    function startCompare(a: string, b: string): void { pair = [a, b]; keys = [a, b]; split = true; pane = 0; compareNow(); focusView(); }
    function stopCompare(): void { pair = null; differences = []; keys = [keys[0], ""]; pane = 0; }
    function compareNow(): void {
        const a = pair && docOf(pair[0]), b = pair && docOf(pair[1]);
        if (!a || !b || !a.ready || !b.ready) return;
        differences = D.hunks(a.buf.lines, b.buf.lines);
        say(differences.length ? differences.length + " " + I18n.tr("chỗ khác") : I18n.tr("Hai tệp giống nhau"));
    }
    function kindFor(side: int): var {
        const d = side ? rightDoc : leftDoc;
        if (!pair || !d || d.key !== pair[side]) return null;
        const list = differences;
        return l => D.kindAt(list, side ? "b" : "a", l);
    }
    function follow(side: int): void {
        const from = side ? right.item : leftView.item, to = side ? leftView.item : right.item;
        if (!pair || !split || pane !== side || !from || !to) return;
        to.goLine(D.twin(differences, side ? "b" : "a", from.topLine));
        to.shift = from.shift;
    }
    function nextDifference(delta: int): void {
        const side = pane === 1 ? "b" : "a", h = view ? D.near(differences, side, view.main.h.l, delta) : null;
        if (h) view.select({ a: { l: h[side], c: 0 }, b: { l: h[side], c: 0 } });
    }
    function play(times: int): void {
        if (!view || recording || !macro.length) return;
        playing = true;
        for (let i = 0; i < times; i++) {
            let moved = false;
            for (const s of macro) { const ok = view.act(s[0], s[1] ?? null); if (s[0] === "seek:" && !ok) { times = 0; break; } moved = moved || ok; }
            if (!moved) break;
        }
        playing = false;
    }
    function sums(): void {
        summer.feed = view.chosen() || T.text(doc.buf);
        summer.stdinEnabled = true;
        summer.running = true;
    }
    function run(id: string): void {
        const d = doc, v = view;
        if (!d) return;
        if (C.inView(id)) { if (v && v.act) v.act(id, null); focusView(); return; }
        const text = v && v.act && d.ready && !d.hex;
        switch (id) {
        case "new": add(); break;
        case "open": choose(); break;
        case "save": save(d, false); break;
        case "saveAs": saveAs(d); break;
        case "saveAll": for (const x of docs) if (x.changed && x.file) x.save("", false); break;
        case "reload": if (d.file) { if (d.changed) { d.outside = true; say(I18n.tr("Còn thay đổi chưa lưu")); } else d.reload(); } break;
        case "close": close(current); break;
        case "quit": quit(); break;
        case "nextTab": pick((current + 1) % docs.length); focusView(); break;
        case "prevTab": pick((current + docs.length - 1) % docs.length); focusView(); break;
        case "split": split = !split; pane = 0; if (!split && pair) stopCompare(); focusView(); break;
        case "other": split = true; keys = [keys[0], pane === 1 ? "" : d.key]; if (pane === 0) { const o = docs.find(x => x !== d); if (o) keys = [o.key, d.key]; pane = 1; } focusView(); break;
        case "wrap": case "hidden": case "symbols": case "map": case "suggest": option(id, !options[id]); focusView(); break;
        case "bigger": option("zoom", options.zoom + 1); break;
        case "smaller": option("zoom", options.zoom - 1); break;
        case "normal": option("zoom", 0); break;
        case "palette": picker.pick(I18n.tr("Mọi lệnh"), C.COMMANDS.map(c => ({ id: c.id, name: I18n.tr(c.name), hint: C.keyName(c) || I18n.tr(C.GROUPS[c.group]), check: options[c.id] === true || c.id === "split" && split || c.id === "record" && recording })), c => { if (c) win.run(c.id); else win.focusView(); }); break;
        case "find": if (text) finder.begin(false); break;
        case "replace": if (text) finder.begin(true); break;
        case "findNext": if (finder.query.ok) finder.go(false); else finder.begin(false); break;
        case "findPrev": if (finder.query.ok) finder.go(true); else finder.begin(false); break;
        case "findFiles": files.begin(d.file ? E.dirOf(d.file) : Paths.home, text ? v.chosen() : ""); break;
        case "goto": if (text) picker.ask(I18n.tr("Đi tới dòng") + " (1–" + d.buf.lines.length + ")", "", t => { const m = /^\s*(\d+)(?:\s*[:,]\s*(\d+))?/.exec(t ?? ""); if (m) v.select({ a: { l: Number(m[1]) - 1, c: Number(m[2] || 1) - 1 }, b: { l: Number(m[1]) - 1, c: Number(m[2] || 1) - 1 } }); win.focusView(); }); break;
        case "column": if (text) picker.ask(I18n.tr("Chữ, hoặc số đầu:bước (vd 1:1, 001)"), "", t => { if (t) v.act("column:", t); win.focusView(); }); break;
        case "encoding": if (text) picker.pick(I18n.tr("Đổi bảng mã khi lưu"), codes(d), c => { if (c) d.setCode(c.id, c.bom); win.focusView(); }); break;
        case "readAs": if (text && d.file) { if (d.changed) { say(I18n.tr("Còn thay đổi chưa lưu")); break; } picker.pick(I18n.tr("Đọc lại bằng bảng mã khác"), codes(d).filter(c => !c.bom || c.id !== "UTF-8"), c => { if (c) d.readAs(c.id); win.focusView(); }); } break;
        case "eol": if (text) picker.pick(I18n.tr("Đổi kiểu xuống dòng"), [["\r\n", "CRLF (Windows)"], ["\n", "LF (Linux, macOS)"], ["\r", "CR (Mac OS 9)"]].map(e => ({ id: e[0], name: e[1], check: !d.buf.mixed && d.buf.eol === e[0] })), c => { if (c) d.setEol(c.id); win.focusView(); }); break;
        case "language": if (text) picker.pick(I18n.tr("Ngôn ngữ tô màu"), [{ id: "", name: I18n.tr("Theo tên tệp") }, { id: "text", name: I18n.tr("Chữ thường, không tô màu") }].concat(L.list()).map(l => ({ id: l.id, name: l.name, check: l.id === d.chosenLang })), c => { if (c) d.setLang(c.id); win.focusView(); }); break;
        case "hex": if (d.binary) say(reasons.binary); else if (d.file && !d.changed) { d.flip(); focusView(); } else say(I18n.tr("Lưu tệp trước đã")); break;
        case "hash": if (text) sums(); break;
        case "count": if (text) { const n = X.count(v.chosen() || T.text(d.buf)); say(n.letters + " " + I18n.tr("chữ") + " · " + n.words + " " + I18n.tr("từ") + " · " + n.lines + " " + I18n.tr("dòng")); } break;
        case "compare": if (text) compare(); break;
        case "compareStop": stopCompare(); break;
        case "diffNext": nextDifference(1); break;
        case "diffPrev": nextDifference(-1); break;
        case "record": if (recording) { recording = false; keep(); say(I18n.tr("Đã ghi macro") + ": " + macro.length); } else { macro = []; recording = true; } break;
        case "play": play(1); break;
        case "playMany": picker.ask(I18n.tr("Phát bao nhiêu lần?"), "10", t => { const n = parseInt(t ?? "", 10); if (n > 0) win.play(Math.min(n, 10000)); win.focusView(); }); break;
        }
    }
    function codes(d: var): var {
        const out = [];
        for (const e of E.ENCODINGS) {
            out.push({ id: e, bom: e.indexOf("UTF-16") === 0, name: e, hint: e === "TCVN" ? "TCVN 5712 (ABC)" : "", check: d.enc === e && (d.bom === (e.indexOf("UTF-16") === 0)) });
            if (e === "UTF-8") out.push({ id: e, bom: true, name: "UTF-8 BOM", hint: "", check: d.enc === e && d.bom });
        }
        return out;
    }

    onClosed: quit()
    onKeysChanged: keep()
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
    Process {
        id: summer
        property string feed: ""
        command: Proc.run([win.io, "sums"])
        onStarted: { write(feed); feed = ""; stdinEnabled = false; }
        stdout: StdioCollector { onStreamFinished: { const list = text.trim().split("\n").map(l => ({ name: l.split(" ")[1], hint: l.split(" ")[0].toUpperCase() })); picker.pick(I18n.tr("Chọn để chép"), list, c => { if (c) { Quickshell.clipboardText = c.name; win.say(I18n.tr("Đã chép")); } win.focusView(); }); } }
    }
    Connections { target: win.pair ? win.docOf(win.pair[0]) : null; function onRevChanged(): void { again.restart(); } }
    Connections { target: win.pair ? win.docOf(win.pair[1]) : null; function onRevChanged(): void { again.restart(); } }
    Timer { id: again; interval: 400; onTriggered: win.compareNow() }
    Timer { id: noteTimer; interval: 4000; onTriggered: win.note = "" }
    Timer { interval: 30000; running: win.leaving; onTriggered: { win.leaving = false; win.visible = true; win.say(win.reasons.failed); } }
    IpcHandler {
        target: "editor"
        function openFile(path: string): string { if (win.leaving || !win.loaded || path[0] !== "/") return "no"; win.openFile(path); return "ok"; }
        function run(id: string): string { if (!C.COMMANDS.some(c => c.id === id)) return "no"; win.run(id); return "ok"; }
        function raise(): string { if (win.leaving) return "no"; raiser.running = true; return "ok"; }
        function state(): string {
            const v = win.view;
            return JSON.stringify({ tabs: win.docs.map(d => ({ name: win.nameOf(d), changed: d.changed, kept: d.kept, outside: d.outside, enc: d.enc, lines: d.buf.lines.length, eol: E.eolName(d.buf.eol), lang: d.lang, hex: d.hex, folds: d.buf.folds.length })), pane: win.pane, macro: win.macro.length, differences: win.differences.length, matches: finder.count, results: files.results.length, options: win.options, current: win.current, split: win.split, carets: v && v.carets ? v.carets.map(k => [k.h.l, k.h.c]) : [], top: v && v.carets ? v.topLine : 0, note: win.note });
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
            if (closer.open || picker.open) return;
            const k = e.key, ctrl = !!(e.modifiers & Qt.ControlModifier);
            const name = k === Qt.Key_F1 ? "f1" : k === Qt.Key_F3 ? "f3" : k === Qt.Key_F12 ? "f12" : k === Qt.Key_Tab ? "tab" : k === Qt.Key_Backtab ? "backtab" : k > 32 && k < 127 ? String.fromCharCode(k).toLowerCase() : "";
            const id = name && (ctrl || name[0] === "f" && name.length > 1) ? C.forKey(name, ctrl, !!(e.modifiers & Qt.ShiftModifier), !!(e.modifiers & Qt.AltModifier)) : "";
            if (ctrl && k >= Qt.Key_1 && k <= Qt.Key_9) { win.pick(Math.min(win.docs.length - 1, k - Qt.Key_1)); win.focusView(); e.accepted = true; }
            else if (id && !C.inView(id) && id.indexOf(":") < 0) { win.run(id); e.accepted = true; }
        }

        EditTabs {
            id: tabs
            anchors { left: parent.left; right: parent.right; top: parent.top; leftMargin: Theme.spacing.small; rightMargin: Theme.spacing.small }
            docs: win.docs
            current: win.current
            onPicked: i => { win.pick(i); win.focusView(); }
            onClosing: i => win.close(i)
            onAdding: win.add()
            onMoving: (from, to) => { win.docs = E.moved(win.docs, from, to); win.keep(); }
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
                IconButton { icon: "undo"; tooltip: I18n.tr("Hoàn tác"); disabled: !win.doc || !win.doc.live.buf.undo.length; onClicked: win.run("undo") }
                IconButton { icon: "redo"; tooltip: I18n.tr("Làm lại"); disabled: !win.doc || !win.doc.live.buf.redo.length; onClicked: win.run("redo") }
                IconButton { icon: "bookmark"; tooltip: I18n.tr("Đánh dấu dòng"); onClicked: win.run("mark") }
                IconButton { icon: "splitscreen_right"; tooltip: I18n.tr("Chia đôi"); toggled: win.split; onClicked: win.run("split") }
                IconButton { icon: "search"; tooltip: I18n.tr("Tìm"); toggled: finder.open; onClicked: finder.open ? finder.finish() : win.run("find") }
                IconButton { icon: "wrap_text"; tooltip: I18n.tr("Tự xuống dòng"); toggled: win.options.wrap; onClicked: win.run("wrap") }
                IconButton { icon: "data_object"; tooltip: I18n.tr("Danh sách hàm"); toggled: win.options.symbols; onClicked: win.run("symbols") }
                IconButton { visible: win.recording; icon: "stop_circle"; tooltip: I18n.tr("Ghi macro / dừng ghi"); toggled: true; onClicked: win.run("record") }
                IconButton { icon: "menu"; tooltip: I18n.tr("Mọi lệnh"); onClicked: win.run("palette") }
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
        FindBar {
            id: finder
            anchors { left: parent.left; right: parent.right; top: banner.visible ? banner.bottom : tools.bottom }
            view: win.view && win.view.act ? win.view : null
            onSaid: text => win.say(text)
        }
        FindFiles {
            id: files
            anchors { left: parent.left; right: parent.right; bottom: status.top }
            onGone: win.focusView()
            onChosen: (path, line, query) => {
                win.openFile(path);
                win.jump = { path, line, query };
                win.jumpNow();
            }
        }
        SymbolPanel {
            id: symbols
            visible: win.options.symbols
            anchors { left: parent.left; top: finder.bottom; bottom: files.top }
            width: visible ? 220 : 0
            doc: win.doc
            line: win.view && win.view.main ? win.view.main.h.l : 0
            onChosen: l => { win.view.select({ a: { l, c: 0 }, b: { l, c: 0 } }); win.focusView(); }
        }
        MapStrip {
            id: strip
            visible: win.options.map && !!view
            anchors { right: parent.right; top: finder.bottom; bottom: files.top }
            width: visible ? 110 : 0
            view: win.options.map && win.view && win.view.act ? win.view : null
        }
        Item {
            id: body
            anchors { left: symbols.right; right: strip.left; top: finder.bottom; bottom: files.top }
            Component {
                id: hexPane
                HexView { file: win.doc ? win.doc.file : "" }
            }
            Loader {
                id: leftView
                active: !!win.leftDoc
                width: win.split ? Math.floor((parent.width - 1) / 2) : parent.width
                height: parent.height
                focus: true
                sourceComponent: win.leftDoc && win.leftDoc.hex ? hexPane : leftPane
                onLoaded: win.focusView()
            }
            Component {
                id: leftPane
                EditView {
                    doc: win.leftDoc
                    side: 0
                    focus: true
                    options: win.options
                    query: finder.open ? finder.query : null
                    diff: win.kindFor(0)
                    onActiveChanged: if (active) win.pane = 0
                    onKey: id => win.run(id)
                    onSaid: text => win.say(text)
                    onScrolled: win.follow(0)
                    onRan: (id, arg) => { if (win.recording && !win.playing) win.macro = win.macro.concat([[id, arg ?? null]]); }
                }
            }
            Rectangle { visible: win.split; x: leftView.width; width: 1; height: parent.height; color: Theme.colors.m3outlineVariant }
            Loader {
                id: right
                active: win.split && !!win.rightDoc
                x: leftView.width + 1
                width: parent.width - x
                height: parent.height
                sourceComponent: win.rightDoc && win.rightDoc.hex ? hexPane : rightPane
                onLoaded: win.focusView()
            }
            Component {
                id: rightPane
                EditView {
                    doc: win.rightDoc
                    side: 1
                    options: win.options
                    query: finder.open ? finder.query : null
                    diff: win.kindFor(1)
                    onActiveChanged: if (active) win.pane = 1
                    onKey: id => win.run(id)
                    onSaid: text => win.say(text)
                    onScrolled: win.follow(1)
                    onRan: (id, arg) => { if (win.recording && !win.playing) win.macro = win.macro.concat([[id, arg ?? null]]); }
                }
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
                        if (d.hex) return [["hex", "Hex"]];
                        if (!v.main) return [];
                        const h = v.main.h, b = d.live.buf;
                        return [["", d.writable ? "" : I18n.tr("Chỉ đọc")], ["", win.recording ? I18n.tr("Đang ghi macro") : ""], ["", v.carets.length > 1 ? v.carets.length + " " + I18n.tr("con trỏ") : ""],
                            ["goto", I18n.tr("Dòng") + " " + (h.l + 1) + ", " + I18n.tr("cột") + " " + (h.c + 1)], ["count", b.lines.length + " " + I18n.tr("dòng")],
                            ["language", L.LANGS[d.lang].name || I18n.tr("Chữ thường")], ["eol", b.mixed ? I18n.tr("Xuống dòng lẫn lộn") : E.eolName(b.eol)], ["encoding", E.encName(d.enc, d.bom)]].filter(x => x[1]);
                    }
                    StyledText {
                        id: fact
                        required property var modelData
                        text: modelData[1]
                        size: "small"
                        color: factArea.containsMouse && modelData[0] ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                        MouseArea { id: factArea; anchors.fill: parent; hoverEnabled: true; cursorShape: fact.modelData[0] ? Qt.PointingHandCursor : Qt.ArrowCursor; onClicked: if (fact.modelData[0]) win.run(fact.modelData[0]) }
                    }
                }
            }
        }
        PickList { id: picker }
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
