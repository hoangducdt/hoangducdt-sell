import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import qs.config
import qs.services
import qs.components
import "../../../lib/viewer.js" as V
import "../../../lib/textbuf.js" as T
import "../../../lib/editor.js" as E
import "../../../lib/proc.js" as Proc
import "../../../lib/editcmds.js" as C
import "../../../lib/edittabs.js" as B
import "../../../lib/filebrowser.js" as FB
import "../../../lib/mimeapps.js" as M
import "../../../lib/wincwd.js" as W
import "../../../lib/launcher.js" as La
import "../../../lib/edittools.js" as X
import "../../../lib/editdiff.js" as D

FloatingWindow {
    id: win

    readonly property bool modal: closer.open || keyer.open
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
    property var macros: []
    property var closed: []
    property var queue: []
    property var floats: []
    property bool calm: false
    property var tops: [0, 0]
    property var lefts: [0, 0]
    property var pair: null
    property var pair3: null
    property string midKey: ""
    property bool triple: false
    property bool splitBefore: false
    property var differences: []
    property var differencesRight: []
    property var diffOpts: ({ ignoreSpace: false, ignoreBlank: false, ignorePattern: "" })
    property var syncPoints: []
    property var syncPoints3: []
    readonly property int syncCount: triple ? syncPoints3.length : syncPoints.length
    readonly property var leftDoc: docOf(keys[0]) ?? docs[0] ?? null
    readonly property var midDoc: docOf(midKey)
    readonly property var rightDoc: docOf(keys[1]) ?? leftDoc
    readonly property int current: docs.indexOf(doc)
    property bool loaded: false
    property var waiting: []
    readonly property var apps: DesktopEntries.applications.values
    property bool leaving: false
    property string note: ""
    property var toClose: null
    property var jump: null
    readonly property var doc: triple && pane === 2 ? midDoc : (split && pane === 1 ? rightDoc : leftDoc)
    readonly property var view: triple && pane === 2 && midView.item ? midView.item : (split && pane === 1 && right.item ? right.item : leftView.item)
    readonly property var reasons: ({ changed: I18n.tr("Tệp đã đổi bên ngoài, chưa ghi đè"), binary: I18n.tr("Đây không phải tệp văn bản"), large: I18n.tr("Tệp quá lớn (trên 256 MB)"),
        denied: I18n.tr("Không có quyền đọc hoặc ghi ở đây"), folder: I18n.tr("Đây không phải một tệp"), letters: I18n.tr("Bảng mã này không hợp với chữ trong tệp"), failed: I18n.tr("Không ghi được"), draft: I18n.tr("Không đọc được bản chưa lưu"), busy: I18n.tr("Tệp đang được đọc lại, thử lưu sau") })
    signal done()

    title: (doc && doc.changed ? "● " : "") + (doc ? nameOf(doc) : "") + " — " + I18n.tr("Trình soạn thảo")
    implicitWidth: 1100
    implicitHeight: 760
    minimumSize: Qt.size(480, 320)
    color: Theme.colors.m3surface

    function nameOf(d: var): string { return d.file ? E.nameOf(d.file) : d.title || I18n.tr("Chưa đặt tên") + " " + d.number; }
    function docOf(key: string): var { return key ? docs.find(d => d.key === key) ?? null : null; }
    function pick(i: int): void {
        const d = docs[i];
        if (!d) return;
        keys = pane === 1 && split && keys[1] ? [keys[0], d.key] : [d.key, keys[1]];
        keep();
    }
    function option(name: string, value: var): void { const o = Object.assign({}, options); o[name] = value; options = E.options(o); C.setKeys(options.keys); keep(); }
    function say(text: string): void { note = text; noteTimer.restart(); }
    property var waitDraft: null
    function make(): var {
        const d = maker.createObject(win);
        d.saved.connect(() => { win.keep(); if (win.toClose !== d) win.say(I18n.tr("Đã lưu")); else if (d.changed) win.close(win.docs.indexOf(d)); else { win.drop(d); win.closeNext(); } });
        d.refused.connect(why => win.refuse(d, why));
        d.readyChanged.connect(() => { Qt.callLater(win.jumpNow); if (win.pair) Qt.callLater(win.compareNow); if (d.ready && win.waitDraft === d) { win.waitDraft = null; Qt.callLater(() => win.close(win.docs.indexOf(d))); } });
        d.kepting.connect(() => { win.keep(); win.leave(); });
        return d;
    }
    function letGo(d: var, why: string): void {
        if (toClose === d) { toClose = null; queue = []; }
        say(nameOf(d) + ": " + (reasons[why] ?? reasons.failed));
    }
    function refuse(d: var, why: string): void {
        letGo(d, why);
        if (B.dropsOnRefusal(d, why)) drop(d);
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
        d.enc = options.newEnc; d.bom = options.newBom; d.buf.eol = options.newEol;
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
        if (waitDraft === d) waitDraft = null;
        closed = B.remember(closed, d.file, 30);
        for (const f of floats) if (f.doc === d) tighten(f);
        const rest = docs.filter(x => x !== d), near = rest[Math.min(i, rest.length - 1)]?.key ?? "";
        if ((pair && pair.indexOf(d.key) >= 0) || (pair3 && pair3.indexOf(d.key) >= 0)) stopCompare();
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
        if (toClose && toClose !== d) { queue = B.later(queue, d.key); return; }
        const how = B.closing(d);
        if (how === "drop") { drop(d); closeNext(); return; }
        pick(i);
        toClose = d;
        if (how === "wait") { waitDraft = d; return; }
        closer.ask(nameOf(d));
    }
    function closeMany(how: string, at: int): void { queue = B.toClose(docs, at, how).map(d => d.key); closeNext(); }
    function closeNext(): void {
        const i = queue.length ? docs.findIndex(d => queue.indexOf(d.key) >= 0) : -1;
        if (i < 0) { queue = []; return; }
        queue = queue.filter(k => k !== docs[i].key);
        close(i);
    }
    function save(d: var, force: bool): void {
        if (!d) return;
        d.backup = options.backup;
        if (d.hex) return;
        if (!d.file) { saveAs(d); return; }
        begin(d, "", force);
    }
    function begin(d: var, path: string, force: bool): void { if (!d.save(path, force) && !d.saving) letGo(d, "busy"); }
    function saveAs(d: var): void {
        if (!d || d.hex) return;
        const start = d.file || Paths.home + "/" + nameOf(d) + ".txt";
        FilePicker.pick({ title: I18n.tr("Lưu thành"), start, save: true }, p => {
            if (!p) { if (win.toClose === d) { win.toClose = null; win.queue = []; } return; }
            if (win.docs.some(x => x !== d && x.file === p)) { win.toClose = null; win.queue = []; win.say(I18n.tr("Tệp này đang mở ở tab khác")); return; }
            d.backup = win.options.backup;
            win.begin(d, p, false);
        });
    }
    function choose(): void {
        FilePicker.pick({ title: I18n.tr("Mở tệp"), start: doc && doc.file ? E.dirOf(doc.file) + "/" : "" }, p => { if (p) win.openFile(p); });
    }
    function focusView(): void { Qt.callLater(() => { if (closer.open || picker.open || menus.open || keyer.open) return; const it = win.split && win.pane === 1 && right.item ? right.item : leftView.item; if (it) it.forceActiveFocus(); }); }
    function keep(): void { if (loaded) sessionTimer.restart(); }
    function sessionText(): string {
        const list = docs.filter(d => d.file || d.kept || d.changed || d.busy);
        return E.writeSession(list.map(d => ({ id: d.key, file: d.file, number: d.number, enc: d.enc, bom: d.bom, stamp: d.stamp, lang: d.chosenLang, pinned: d.pinned, tint: d.tint, locked: d.locked, title: d.title, marks: d.buf.marks, views: d.views })), Math.max(0, list.indexOf(leftDoc)), split, { options, macro, macros, closed, right: list.indexOf(docOf(keys[1])), pane });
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
        C.setKeys(options.keys);
        macro = s.macro;
        macros = s.macros;
        closed = s.closed;
        split = s.split;
        if (list.length) keys = [list[s.current].key, list[s.right]?.key ?? ""];
        pane = s.pane;
        const cli = D.parseCliMode(Quickshell.env("SELL_DIFF_MODE"), given, Quickshell.env("SELL_DIFF_OUT"));
        if (cli) {
            if (cli.mode === "dirdiff") {
                if (!docs.length) add();
                diffTools.openDirs(cli.paths);
            } else if (cli.mode === "diff") {
                openFile(cli.paths[0]);
                openFile(cli.paths[1]);
                const da = docs.find(x => x.file === cli.paths[0]), db = docs.find(x => x.file === cli.paths[1]);
                if (da && db) startCompare(da.key, db.key);
            } else if (cli.mode === "diff3") {
                openThreePanes(cli.paths[0], cli.paths[1], cli.paths[2]);
            } else if (cli.mode === "merge") {
                const mid = cli.out || cli.paths[0];
                openThreePanes(cli.paths[1], mid, cli.paths[2]);
                diffTools.openMergeCli(cli.paths[0], cli.paths[1], cli.paths[2], cli.out);
            }
        } else {
            for (const p of given) openFile(p);
        }
        if (!docs.length) add();
        loaded = true;
        for (const p of waiting) openFile(p);
        waiting = [];
        keep();
        focusView();
    }

    function openThreePanes(a: string, b: string, c: string): void {
        openFile(a);
        openFile(b);
        openFile(c);
        const da = docs.find(x => x.file === a), db = docs.find(x => x.file === b), dc = docs.find(x => x.file === c);
        if (da && db && dc) startCompare3(da.key, db.key, dc.key);
    }
    function setDiffOpt(k: string, v: var): void {
        const next = Object.assign({}, diffOpts);
        next[k] = v;
        diffOpts = next;
        compareNow();
    }
    function addSyncPointNow(): void {
        if (triple && pair3) {
            if (!leftView.item || !midView.item || !right.item) return;
            const at = [leftView.item, midView.item, right.item].map(v => v.main ? v.main.h.l : 0);
            syncPoints3 = D.addSyncPoint3(syncPoints3, at[0], at[1], at[2]);
            compareNow();
            say(I18n.tr("Đã đặt điểm đồng bộ") + " (" + at.map(l => l + 1).join(" ↔ ") + ")");
            return;
        }
        if (!pair || !leftView.item || !right.item) return;
        const la = leftView.item.main ? leftView.item.main.h.l : 0;
        const lb = right.item.main ? right.item.main.h.l : 0;
        syncPoints = D.addSyncPoint(syncPoints, la, lb);
        compareNow();
        say(I18n.tr("Đã đặt điểm đồng bộ") + " (" + (la + 1) + " ↔ " + (lb + 1) + ")");
    }
    function clearSyncPoints(): void {
        syncPoints = [];
        syncPoints3 = [];
        compareNow();
    }
    function savePatch(): void {
        const a = pair && docOf(pair[0]), b = pair && docOf(pair[1]);
        if (!a || !b || !a.ready || !b.ready) return;
        const patch = D.unifiedPatch(a.buf.lines, b.buf.lines, nameOf(a), nameOf(b), 3);
        if (!patch) { say(I18n.tr("Hai tệp giống nhau")); return; }
        const startDir = a.file ? E.dirOf(a.file) : Paths.home;
        FilePicker.pick({ title: I18n.tr("Lưu tệp vá"), start: startDir + "/diff.patch", save: true }, p => {
            if (!p) return;
            job.go([io, "save", p, "UTF-8", "0", "any"], patch, code => say(code ? reasons.failed : I18n.tr("Đã lưu tệp vá")));
        });
    }
    function writeTextFile(path: string, content: string, okText: string): void {
        if (!path) return;
        job.go([io, "save", path, "UTF-8", "0", "any"], content, code => say(code ? reasons.failed : okText));
    }

    function compare(): void {
        const mine = doc, items = docs.filter(d => d !== mine && !d.hex).map(d => ({ name: nameOf(d), hint: E.dirOf(d.file), key: d.key }));
        picker.pick(I18n.tr("So sánh với…"), items.concat({ name: I18n.tr("Mở tệp"), hint: "", key: "" }), c => {
            if (!c) return;
            if (c.key) { startCompare(mine.key, c.key); return; }
            FilePicker.pick({ title: I18n.tr("Mở tệp"), start: mine.file ? E.dirOf(mine.file) + "/" : "" }, p => { if (!p) return; win.openFile(p); const d = win.docs.find(x => x.file === p); if (d && d !== mine) win.startCompare(mine.key, d.key); });
        });
    }
    function startCompare(a: string, b: string): void { if (!pair) splitBefore = split; triple = false; pair3 = null; midKey = ""; differencesRight = []; syncPoints = []; syncPoints3 = []; pair = [a, b]; keys = [a, b]; split = true; pane = 0; compareNow(); focusView(); }
    function startCompare3(a: string, b: string, c: string): void { if (!pair) splitBefore = split; pair = [a, b]; pair3 = [a, b, c]; keys = [a, c]; midKey = b; split = true; triple = true; pane = 2; syncPoints = []; syncPoints3 = []; compareNow(); focusView(); }
    function stopCompare(): void { pair = null; pair3 = null; triple = false; midKey = ""; differences = []; differencesRight = []; syncPoints = []; syncPoints3 = []; keys = [keys[0], ""]; pane = 0; split = splitBefore; }
    function compareNow(): void {
        const opts = Object.assign({}, diffOpts, { syncPoints });
        if (triple && pair3) {
            const a = docOf(pair3[0]), m = docOf(pair3[1]), r = docOf(pair3[2]);
            if (!a || !m || !r || !a.ready || !m.ready || !r.ready) return;
            const pins = D.splitSync3(syncPoints3);
            differences = D.hunks(a.buf.lines, m.buf.lines, Object.assign({}, opts, { syncPoints: pins.left }));
            differencesRight = D.hunks(m.buf.lines, r.buf.lines, Object.assign({}, opts, { syncPoints: pins.right }));
            const total = differences.length + differencesRight.length;
            say(total ? total + " " + I18n.tr("chỗ khác") : I18n.tr("Ba tệp giống nhau"));
            return;
        }
        const a = pair && docOf(pair[0]), b = pair && docOf(pair[1]);
        if (!a || !b || !a.ready || !b.ready) return;
        differences = D.hunks(a.buf.lines, b.buf.lines, opts);
        say(differences.length ? differences.length + " " + I18n.tr("chỗ khác") : I18n.tr("Hai tệp giống nhau"));
    }
    function kindFor(side: int): var {
        if (triple && pair3) {
            const hl = differences, hr = differencesRight;
            if (side === 0) return l => D.kindAt(hl, "a", l);
            if (side === 2) return l => D.kindAt3(hl, hr, l);
            if (side === 1) return l => D.kindAt(hr, "b", l);
            return null;
        }
        const d = side ? rightDoc : leftDoc;
        if (!pair || !d || d.key !== pair[side]) return null;
        const list = differences;
        return l => D.kindAt(list, side ? "b" : "a", l);
    }
    function spansFor(side: int): var {
        if (triple && pair3) {
            const a = docOf(pair3[0]), m = docOf(pair3[1]), r = docOf(pair3[2]);
            if (!a || !m || !r) return null;
            const hl = differences, hr = differencesRight;
            if (side === 0) return l => D.changedSpans(hl, "a", l, a.buf.lines, m.buf.lines);
            if (side === 1) return l => D.changedSpans(hr, "b", l, m.buf.lines, r.buf.lines);
            if (side === 2) return l => D.changedSpans(hl, "b", l, a.buf.lines, m.buf.lines).concat(D.changedSpans(hr, "a", l, m.buf.lines, r.buf.lines));
            return null;
        }
        const d = side ? rightDoc : leftDoc;
        if (!pair || !d || d.key !== pair[side]) return null;
        const a = docOf(pair[0]), b = docOf(pair[1]);
        if (!a || !b) return null;
        const list = differences;
        return l => D.changedSpans(list, side ? "b" : "a", l, a.buf.lines, b.buf.lines);
    }
    function follow(side: int): void {
        if (triple && pair3) {
            if (pane !== side) return;
            const lv = leftView.item, mv = midView.item, rv = right.item;
            if (!lv || !mv || !rv || !lv.act || !mv.act || !rv.act) return;
            if (side === 0) {
                const ml = D.twin(differences, "a", lv.topLine);
                mv.goLine(ml); mv.shift = lv.shift;
                rv.goLine(D.twin(differencesRight, "a", ml)); rv.shift = lv.shift;
            } else if (side === 2) {
                lv.goLine(D.twin(differences, "b", mv.topLine)); lv.shift = mv.shift;
                rv.goLine(D.twin(differencesRight, "a", mv.topLine)); rv.shift = mv.shift;
            } else if (side === 1) {
                const ml = D.twin(differencesRight, "b", rv.topLine);
                mv.goLine(ml); mv.shift = rv.shift;
                lv.goLine(D.twin(differences, "b", ml)); lv.shift = rv.shift;
            }
            return;
        }
        const from = side ? right.item : leftView.item, to = side ? leftView.item : right.item;
        if (!split || !from || !to || !from.act || !to.act) return;
        if (!pair) {
            const down = from.topLine - tops[side], over = from.leftCell - lefts[side];
            tops[side] = from.topLine; lefts[side] = from.leftCell;
            if (pane !== side) return;
            if (options.syncRows && down) { to.goLine(to.topLine + down); tops[1 - side] = to.topLine; }
            if (options.syncColumns && over) { to.leftCell = Math.max(0, to.leftCell + over); lefts[1 - side] = to.leftCell; }
            return;
        }
        if (pane !== side) return;
        to.goLine(D.twin(differences, side ? "b" : "a", from.topLine));
        to.shift = from.shift;
    }
    function nextDifference(delta: int): void {
        if (triple && pair3) {
            const list = pane === 1 ? differencesRight : differences;
            const side = pane === 0 ? "a" : "b";
            const h = view ? D.near(list, side, view.main.h.l, delta) : null;
            if (h) view.select({ a: { l: h[side], c: 0 }, b: { l: h[side], c: 0 } });
            return;
        }
        const side = pane === 1 ? "b" : "a", h = view ? D.near(differences, side, view.main.h.l, delta) : null;
        if (h) view.select({ a: { l: h[side], c: 0 }, b: { l: h[side], c: 0 } });
    }
    function replaceDocLines(d: var, lines: var): void {
        if (!d || !d.buf || d.locked) return;
        const e = D.lineEdit(d.buf.lines, lines);
        if (!e) return;
        T.change(d.buf, [T.caret(e.from.l, e.from.c)], [e], () => [T.caret(e.from.l, e.from.c)], "");
        d.touched();
        if (pair || pair3) compareNow();
    }
    function applyDiffHunk(dir: string): void {
        if (triple && pair3) {
            const a = docOf(pair3[0]), m = docOf(pair3[1]), r = docOf(pair3[2]);
            if (!a || !m || !r) return;
            const line = view && view.main ? view.main.h.l : 0;
            if (dir === "a->b") {
                const h = D.hunkAt(differences, pane === 0 ? "a" : "b", line) || D.near(differences, pane === 0 ? "a" : "b", line, 1);
                if (h) replaceDocLines(m, D.applyHunk(a.buf.lines, m.buf.lines, h, "a->b"));
            } else {
                const h = D.hunkAt(differencesRight, pane === 1 ? "b" : "a", line) || D.near(differencesRight, pane === 1 ? "b" : "a", line, 1);
                if (h) replaceDocLines(m, D.applyHunk(m.buf.lines, r.buf.lines, h, "b->a"));
            }
            return;
        }
        const a = pair && docOf(pair[0]), b = pair && docOf(pair[1]);
        if (!a || !b || !differences.length) return;
        const side = pane === 1 ? "b" : "a";
        const line = view && view.main ? view.main.h.l : 0;
        const h = D.hunkAt(differences, side, line) || D.near(differences, side, line, 1);
        if (!h) return;
        if (dir === "a->b") replaceDocLines(b, D.applyHunk(a.buf.lines, b.buf.lines, h, "a->b"));
        else replaceDocLines(a, D.applyHunk(a.buf.lines, b.buf.lines, h, "b->a"));
    }
    function openMemoryTab(titleText: string, content: string, isLocked: bool): var {
        const d = make();
        d.key = E.freshId(docs.map(x => x.key), Date.now());
        d.title = titleText;
        d.buf = T.create(content);
        d.ready = true;
        d.locked = isLocked;
        docs = docs.concat(d);
        pick(docs.length - 1);
        if (!isLocked) { d.buf.saved = -1; d.touched(); }
        return d;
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
    function showSums(text: string): void { const list = text.trim().split("\n").map(l => ({ name: l.split(" ")[1], hint: l.split(" ")[0].toUpperCase() })); picker.pick(I18n.tr("Chọn để chép"), list, c => { if (c) { Quickshell.clipboardText = c.name; win.say(I18n.tr("Đã chép")); } win.focusView(); });  }
    function sums(): void {
        summer.feed = view.chosen() || T.text(doc.buf);
        summer.stdinEnabled = true;
        summer.running = true;
    }
    function openMenu(group: string, by: var): void { const p = by.mapToItem(null, 0, by.height); menus.show(C.menu(group), p.x, p.y); menus.group = group; }
    function has(d: var): bool { if (d.file) return true; say(I18n.tr("Tab này chưa có tệp trên đĩa")); return false; }
    function clip(text: string): void { if (text) { Quickshell.clipboardText = text; say(I18n.tr("Đã chép")); } }
    function flag(d: var, name: string, value: var): void { d[name] = value; keep(); }
    function order(list: var): void { docs = list; keep(); }
    function rename(d: var): void {
        picker.stem = true;
        picker.ask(d.file ? I18n.tr("Tên tệp mới") : I18n.tr("Tên tab"), nameOf(d), t => {
            focusView();
            const name = (t ?? "").trim();
            if (t === null || name === nameOf(d)) return;
            if (B.badName(name)) { say(I18n.tr("Tên này không dùng được")); return; }
            if (!d.file) { flag(d, "title", name); return; }
            const to = (E.dirOf(d.file) === "/" ? "" : E.dirOf(d.file)) + "/" + name;
            job.go([io, "rename", d.file, to], null, code => { if (code) say(code === 10 ? I18n.tr("Đã có tệp trùng tên") : code === 6 ? reasons.denied : reasons.failed); else { d.file = to; d.named(); d.fresh(); tree.refresh(); } });
        });
    }
    function trash(d: var): void {
        picker.pick(I18n.tr("Chuyển vào thùng rác?"), [{ id: "yes", name: I18n.tr("Chuyển vào thùng rác") + ": " + nameOf(d) }, { id: "", name: I18n.tr("Không chuyển") }], c => {
            focusView();
            if (!c || !c.id) return;
            job.go(V.trashArgv(d.file), null, code => { if (code) say(I18n.tr("Không chuyển được vào thùng rác")); else { drop(d); tree.refresh(); } });
        });
    }
    function printOut(d: var): void {
        job.go([io, "printers"], null, (code, out) => {
            const list = [{ id: "", name: I18n.tr("Máy in mặc định") }].concat(out.split("\n").filter(x => x).map(x => ({ id: x, name: x })));
            picker.pick(I18n.tr("In…"), list, c => { focusView(); if (c) job.go([io, "print", c.id, nameOf(d)], T.text(d.buf), code2 => say(code2 ? I18n.tr("Không in được") : I18n.tr("Đã gửi tới máy in"))); });
        });
    }
    function openWith(d: var): void {
        job.go(V.infoArgv(d.file), null, (code, out) => {
            const i = V.parseInfo(out), mime = i && M.validMime(i.mime) ? i.mime : "text/plain";
            job.go(FB.handlersArgv(M.HANDLERS_SH, mime), null, (c1, first) => job.go(FB.handlersArgv(M.HANDLERS_SH, "text/html"), null, (c2, web) => {
                const list = M.openers(apps, M.parseHandlers(first).concat(M.parseHandlers(web)), "dev.hoangducdt.sell.edit");
                if (!list.length) { say(I18n.tr("Không có ứng dụng nào khác mở được loại này")); focusView(); return; }
                picker.pick(I18n.tr("Mở bằng ứng dụng khác…"), list.map(h => ({ id: h.id, name: h.name })), c => { focusView(); const a = c && V.launchArgv(c.id, d.file, I18n.tr("Không mở được bằng ứng dụng này")); if (a) Quickshell.execDetached(a); });
            }));
        });
    }
    function sessionFile(save2: bool): void {
        FilePicker.pick({ title: save2 ? I18n.tr("Lưu danh sách tab ra tệp…") : I18n.tr("Mở danh sách tab từ tệp…"), start: Paths.home + (save2 ? "/tabs.json" : "/"), save: save2 }, p => {
            if (!p) return;
            if (save2) { job.go([io, "save", p, "UTF-8", "0", "any"], E.writeSession(docs.filter(d => d.file).map(d => ({ id: d.key, file: d.file, number: 0, enc: d.enc, bom: d.bom, stamp: "none", lang: d.chosenLang, marks: d.buf.marks, views: d.views })), 0, false), code => say(code ? reasons.failed : I18n.tr("Đã lưu danh sách tab"))); return; }
            job.go([io, "open", p], null, (code, out) => { const o = code ? null : E.parseOpen(out), list = o ? E.readSession(o.text).tabs.filter(t => t.file) : []; if (!list.length) say(I18n.tr("Không đọc được danh sách này")); for (const t of list) openFile(t.file); });
        });
    }
    function sortTabs(how: string): void {
        const files = docs.map(d => d.file || "/");
        job.go([io, "times"].concat(files), null, (code, out) => {
            const times = out.split("\n"), at = {};
            files.forEach((f, i) => at[docs[i]?.key ?? ""] = Number(times[i]) || 0);
            order(B.sorted(docs, how, d => ({ name: nameOf(d), path: d.file || "\uffff" + nameOf(d), size: d.buf.lines.reduce((n, l) => n + l.length + 1, 0), time: at[d.key] })));
        });
    }
    function panel(name: string): void { const o = Object.assign({}, options); for (const k of ["symbols", "docs", "files"]) o[k] = k === name && !options[k]; if (o.files && !o.tree) o.tree = doc && doc.file ? E.dirOf(doc.file) : Paths.home; options = E.options(o); keep(); focusView(); }
    function showTree(dir: string): void { options = E.options(Object.assign({}, options, { tree: dir, files: true, symbols: false, docs: false })); keep(); }
    function pickTree(): void { FilePicker.pick({ folder: true, title: I18n.tr("Chọn thư mục"), start: options.tree || Paths.home }, p => { if (p) win.showTree(p); }); }
    function insertText(text: string): void { if (view && view.act && text) view.act("insert:", text); focusView(); }
    function dated(form: string): string { return Qt.locale({ vi: "vi_VN", en: "en_US", zh: "zh_CN" }[I18n.lang] || "vi_VN").toString(new Date(), form); }
    function charList(): var {
        const names = ["NUL", "SOH", "STX", "ETX", "EOT", "ENQ", "ACK", "BEL", "BS", "TAB", "LF", "VT", "FF", "CR", "SO", "SI", "DLE", "DC1", "DC2", "DC3", "DC4", "NAK", "SYN", "ETB", "CAN", "EM", "SUB", "ESC", "FS", "GS", "RS", "US"], out = [];
        const add = (n, name) => out.push({ code: n, name, hint: n + " · U+" + n.toString(16).toUpperCase().padStart(4, "0") });
        for (let n = 1; n < 256; n++) if (n !== 10 && n !== 13) add(n, n < 32 ? names[n] : n === 32 ? "SPACE" : n === 127 ? "DEL" : n >= 128 && n < 160 ? "C1" : n === 160 ? "NBSP" : n === 173 ? "SHY" : String.fromCharCode(n));
        for (const ch of "–—‘’“”„…•·‹›€₫£¥©®™°±×÷≈≠≤≥∞√∑∏∫∂πµΩαβγδλσφ←↑→↓↔⇒⇔✓✗★☆●○■□▲▼◆") if (ch.charCodeAt(0) > 255) add(ch.charCodeAt(0), ch);
        return out;
    }
    function loosen(d: var): void {
        const f = floater.createObject(win, { doc: d });
        floats = floats.concat(f);
        f.gone.connect(() => win.tighten(f));
        f.running.connect(id => { win.pick(win.docs.indexOf(d)); if (id !== "save") raiser.running = true; win.run(id); });
    }
    function tighten(f: var): void { if (floats.indexOf(f) < 0) return; floats = floats.filter(x => x !== f); f.visible = false; f.destroy(); }
    function stateOf(id: string): var {
        const d = doc, at = current, what = id.split(":")[1] ?? "", onDisk = !!(d && d.file);
        if (options[id] === true) return { check: true };
        switch (id.split(":")[0]) {
        case "split": return { check: split };
        case "record": return { check: recording };
        case "calm": return { check: calm };
        case "pin": return { check: !!d && d.pinned };
        case "lock": return { check: !!d && d.locked };
        case "tail": return { check: !!d && d.tail, dim: !onDisk };
        case "fileLock": return { check: !!d && !d.writable, dim: !onDisk };
        case "tabTint": return { color: B.TINTS[Number(what)], check: !!d && d.tint === Number(what) && d.tint > 0 };
        case "tint": case "tintOne": return { color: ["", "#e8b84a", "#6fbf73", "#5aa9e6", "#ef8354", "#b388eb"][Number(what)] };
        case "save": return { dim: !d || !d.changed && onDisk };
        case "undo": return { dim: !d || !d.live.buf.undo.length };
        case "redo": return { dim: !d || !d.live.buf.redo.length };
        case "folder": case "term": case "tree": case "openWith": case "trash": case "reload": case "copyPath": case "copyDir": case "readAs": case "hex": return { dim: !onDisk };
        case "closeLeft": case "tabLeft": case "tabStart": return { dim: at <= 0 };
        case "closeRight": case "tabRight": case "tabEnd": return { dim: at >= docs.length - 1 };
        case "reopen": case "recent": return { dim: !closed.length };
        case "play": case "playMany": case "macroSave": return { dim: !macro.length || recording };
        case "macroRun": case "macroDrop": return { dim: !macros.length };
        case "compareStop": case "diffNext": case "diffPrev": case "diffPushRight": case "diffPushLeft": return { dim: !pair };
        case "focusOther": case "syncRows": case "syncColumns": return { dim: !split };
        }
        return {};
    }
    function runSub(kind: string, what: string): void {
        const d = doc, v = view;
        switch (kind) {
        case "tabTint": flag(d, "tint", Number(what)); break;
        case "tabSort": sortTabs(what); break;
        case "stamp":
            if (what !== "custom") insertText(dated(X.STAMPS[what]));
            else picker.ask(I18n.tr("Mẫu ngày giờ"), options.stamp, t => { focusView(); if (t) { option("stamp", t); insertText(dated(t)); } });
            break;
        }
        if (v) focusView();
    }
    function run(id: string): void {
        const d = doc, v = view;
        if (!d) return;
        if (C.inView(id)) { if (v && v.act) v.act(id, null); focusView(); return; }
        const text = v && v.act && d.ready && !d.hex, colon = id.indexOf(":");
        if (colon > 0) { runSub(id.slice(0, colon), id.slice(colon + 1)); return; }
        switch (id) {
        case "recent": picker.pick(I18n.tr("Mở gần đây…"), closed.map(p => ({ name: E.nameOf(p), hint: E.dirOf(p), path: p })), c => { focusView(); if (c) openFile(c.path); }); break;
        case "reopen": { const p = closed.find(x => !docs.some(y => y.file === x)); if (p) { closed = closed.filter(x => x !== p); openFile(p); } else say(I18n.tr("Chưa có tab nào vừa đóng")); break; }
        case "folder": if (has(d)) Quickshell.execDetached(["xdg-open", E.dirOf(d.file)]); break;
        case "term": if (has(d)) Quickshell.execDetached(W.here(E.dirOf(d.file), Config.terminal())); break;
        case "tree": if (has(d)) showTree(E.dirOf(d.file)); break;
        case "openWith": if (has(d)) openWith(d); break;
        case "saveCopy": if (text) FilePicker.pick({ title: I18n.tr("Lưu một bản sao thành…"), start: d.file || Paths.home + "/" + nameOf(d) + ".txt", save: true }, p => {
                if (!p) return;
                if (docs.some(x => x.file === p)) { say(I18n.tr("Tệp này đang mở ở tab khác")); return; }
                job.go([io, "save", p, d.enc, d.bom ? "1" : "0", "any"], T.text(d.buf), code => say(code ? reasons[E.trouble(code)] ?? reasons.failed : I18n.tr("Đã lưu bản sao")));
            }); break;
        case "rename": rename(d); break;
        case "trash": if (has(d)) trash(d); break;
        case "print": if (text) printOut(d); break;
        case "sessionSave": sessionFile(true); break;
        case "sessionLoad": sessionFile(false); break;
        case "closeAll": case "closeOthers": case "closeLeft": case "closeRight": case "closeUnchanged": case "closeUnpinned": closeMany(id.slice(5), current); break;
        case "chars": if (text) picker.pick(I18n.tr("Ký tự đặc biệt…"), charList(), c => { focusView(); if (c) insertText(String.fromCharCode(c.code)); }); break;
        case "clips": Quickshell.execDetached(V.shellArgv(Quickshell.shellDir, ["shell", "toggle", "clipboard"])); break;
        case "pasteHtml": case "pasteRtf": job.go([io, "clip", id === "pasteHtml" ? "text/html" : "text/rtf"], null, (code, out) => { if (code || !out) say(I18n.tr("Clipboard không có dạng này")); else insertText(out); }); break;
        case "copyPath": if (has(d)) clip(d.file); break;
        case "copyName": clip(nameOf(d)); break;
        case "copyDir": if (has(d)) clip(E.dirOf(d.file)); break;
        case "copyNames": clip(docs.map(nameOf).join("\n")); break;
        case "copyPaths": clip(docs.filter(x => x.file).map(x => x.file).join("\n")); break;
        case "completePath": if (text) {
                const before = E.pathBefore(d.buf.lines[v.main.h.l], v.main.h.c), cut = before.lastIndexOf("/") + 1, start = before.slice(cut);
                if (before) job.go([io, "names", E.pathIn(before.slice(0, cut) || "/", d.file ? E.dirOf(d.file) : Paths.home, Paths.home)], null, (code, out) => { if (!code && v.offerPaths) v.offerPaths(before, E.entries(out).map(e => e.name + (e.folder ? "/" : "")).filter(n => n.toLowerCase().indexOf(start.toLowerCase()) === 0)); });
            } break;
        case "pickedOpen": case "pickedFolder": if (text) {
                const line = d.buf.lines[v.main.h.l], c = v.main.h.c, near = (/[^\s"'<>()]*$/.exec(line.slice(0, c)) || [""])[0] + (/^[^\s"'<>()]*/.exec(line.slice(c)) || [""])[0];
                const p = E.pathIn(v.chosen() || near.replace(/:\d+(?::\d+)?:?$/, ""), d.file ? E.dirOf(d.file) : Paths.home, Paths.home);
                if (p) job.go([io, "stamp", p], null, (code, out) => { if (out.trim() === "none" || code) say(I18n.tr("Không có tệp nào tên như vậy")); else if (id === "pickedOpen") openFile(p); else Quickshell.execDetached(["xdg-open", E.dirOf(p)]); });
            } break;
        case "pickedWeb": if (text) { const w = v.chosen().trim(); if (w) Quickshell.execDetached(["xdg-open", La.webUrl(Config.get("launcher.webEngine", "google"), w, La.engines(Config.get("launcher.engines", [])))]); } break;
        case "lock": flag(d, "locked", !d.locked); break;
        case "lockAll": case "unlockAll": for (const x of docs) x.locked = id === "lockAll"; keep(); break;
        case "fileLock": if (has(d)) job.go([io, "may", d.file, d.writable ? "0" : "1"], null, (code, out) => { if (code) { say(I18n.tr("Không đổi được quyền của tệp")); return; } d.writable = out.trim() === "1"; say(d.writable ? I18n.tr("Đã cho ghi tệp") : I18n.tr("Đã khoá quyền ghi của tệp")); }); break;
        case "splitRows": if (text) picker.ask(I18n.tr("Số chữ mỗi dòng"), "80", t => { const n = parseInt(t ?? "", 10); if (n > 0) v.act("wrapRows:", n); focusView(); }); break;
        case "hitNext": case "hitPrev": files.step(id === "hitNext" ? 1 : -1); break;
        case "findCode": if (text) picker.pick(I18n.tr("Tìm ký tự theo khoảng mã…"), [{ id: "[\\u0080-\\uffff]", name: I18n.tr("Không có trong bảng ASCII") }, { id: "[\\u0000-\\u007f]", name: I18n.tr("Chỉ ký tự ASCII") }, { id: "[\\u0000-\\u0008\\u000b-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028\\u2029\\ufeff]", name: I18n.tr("Ký tự điều khiển") }, { id: "", name: I18n.tr("Khoảng mã, vd 128-65535") }], c => {
                const go = re => { if (re && !v.act("seek:", [re, { mode: "regex", caseful: true }, false])) say(I18n.tr("Không tìm thấy")); focusView(); };
                if (c && !c.id) Qt.callLater(() => picker.ask(I18n.tr("Khoảng mã, vd 128-65535"), "", t => go(E.codeRange(t)))); else go(c ? c.id : "");
            }); break;
        case "firstTab": pick(0); focusView(); break;
        case "lastTab": pick(docs.length - 1); focusView(); break;
        case "tabList": picker.pick(I18n.tr("Chọn tab…"), docs.map((x, i) => ({ name: nameOf(x), hint: x.file ? E.dirOf(x.file) : "", at: i, check: x === d })), c => { if (c) pick(c.at); focusView(); }); break;
        case "pin": flag(d, "pinned", !d.pinned); order(B.settled(docs)); break;
        case "tabStart": order(B.moved(docs, current, 0)); break;
        case "tabEnd": order(B.moved(docs, current, docs.length - 1)); break;
        case "tabLeft": order(B.moved(docs, current, Math.max(0, current - 1))); break;
        case "tabRight": order(B.moved(docs, current, current + 1)); break;
        case "clone": split = true; keys = [d.key, d.key]; pane = 1 - pane; focusView(); break;
        case "window": loosen(d); break;
        case "bar": case "ends": case "guides": case "wrapMark": case "syncRows": case "syncColumns": case "autoPair": case "autoIndent": case "spaces": case "backup": option(id, !options[id]); focusView(); break;
        case "full": Quickshell.execDetached(["niri", "msg", "action", "fullscreen-window"]); break;
        case "floating": Quickshell.execDetached(["niri", "msg", "action", "toggle-window-floating"]); break;
        case "calm": calm = !calm; if (calm) say(I18n.tr("Chỉ hiện chữ") + " · Shift+F11"); focusView(); break;
        case "docs": case "files": panel(id); break;
        case "filesPick": pickTree(); break;
        case "focusOther": if (split) { pane = 1 - pane; focusView(); } break;
        case "summary": if (text) job.go([io, "times", d.file || "/"], null, (code, out) => {
                const all = T.text(d.buf), n = X.count(all), some = v.chosen(), when = Number(out.trim());
                const rows = [[I18n.tr("Đường dẫn"), d.file || nameOf(d)], [I18n.tr("Cỡ tệp"), E.sizeName(unescape(encodeURIComponent(all)).length)], d.file && when ? [I18n.tr("Lúc sửa"), Qt.formatDateTime(new Date(when * 1000), "dd/MM/yyyy HH:mm:ss")] : null, [I18n.tr("Số chữ"), n.letters], [I18n.tr("Số từ"), n.words], [I18n.tr("Số dòng"), n.lines], some ? [I18n.tr("Đang chọn"), X.count(some).letters] : null];
                picker.pick(I18n.tr("Thông tin tệp…"), rows.filter(x => x).map(x => ({ name: x[0], hint: String(x[1]) })), c => { if (c) clip(c.hint); focusView(); });
            }); break;
        case "tail": if (has(d)) { flag(d, "tail", !d.tail); if (d.tail) { d.locked = true; d.reload(); } else d.locked = false; say(d.tail ? I18n.tr("Đang theo dõi") : I18n.tr("Thôi theo dõi")); } break;
        case "languages": job.go([io, "stamp", EditLang.file], null, (code, out) => { if (out.trim() !== "none") { openFile(EditLang.file); return; } job.go(["sh", "-c", 'mkdir -p -- "${1%/*}" && set -C && cat > "$1"', "sh", EditLang.file], EditLang.sample, code2 => { if (code2) say(reasons.failed); else { openFile(EditLang.file); say(I18n.tr("Đã thêm tệp mẫu, sửa rồi mở lại app")); } }); }); break;
        case "hashFiles": FilePicker.pick({ title: I18n.tr("Mã băm của tệp…"), start: d.file || Paths.home + "/" }, p => { if (p) job.go(["sh", "-c", 'exec "$1" sums < "$2"', "sh", io, p], null, (code, out) => { if (code) say(reasons.denied); else showSums(out); }); }); break;
        case "macroSave": if (!macro.length) { say(I18n.tr("Chưa ghi macro nào")); break; } picker.ask(I18n.tr("Tên macro"), "", t => { focusView(); if (t) { macros = macros.filter(m => m.name !== t).concat({ name: t, steps: macro }); keep(); } }); break;
        case "macroRun": case "macroDrop": if (!macros.length) { say(I18n.tr("Chưa lưu macro nào")); break; } picker.pick(id === "macroRun" ? I18n.tr("Phát macro đã lưu…") : I18n.tr("Xoá macro đã lưu…"), macros.map(m => ({ name: m.name, hint: String(m.steps.length) })), c => {
                focusView();
                if (!c) return;
                if (id === "macroDrop") { macros = macros.filter(m => m.name !== c.name); keep(); return; }
                macro = macros.find(m => m.name === c.name).steps;
                play(1);
            }); break;
        case "command": picker.ask(I18n.tr("Lệnh ({file} {dir} {name} {word} {line})"), options.command, t => {
                focusView();
                if (!t) return;
                option("command", t);
                const cmd = E.commandArgv(t, { file: d.file, dir: d.file ? E.dirOf(d.file) : Paths.home, name: nameOf(d), word: text ? v.chosen() : "", line: text ? v.main.h.l + 1 : 1 }, 'exec "${SHELL:-sh}"');
                Quickshell.execDetached(La.terminalArgv(Config.terminal(), cmd));
            }); break;
        case "tabWidth": picker.pick(I18n.tr("Độ rộng tab…"), [2, 3, 4, 8].map(n => ({ name: String(n), n, check: options.tab === n })), c => { if (c) option("tab", c.n); focusView(); }); break;
        case "newAs": picker.pick(I18n.tr("Bảng mã và kiểu xuống dòng cho tệp mới…"), [].concat(...[["\n", "LF"], ["\r\n", "CRLF"], ["\r", "CR"]].map(e => [["UTF-8", false], ["UTF-8", true], ["UTF-16LE", true], ["WINDOWS-1258", false], ["WINDOWS-1252", false]].map(c => ({ name: E.encName(c[0], c[1]) + " · " + e[1], enc: c[0], bom: c[1], eol: e[0], check: options.newEnc === c[0] && options.newBom === c[1] && options.newEol === e[0] })))), c => { if (c) { options = E.options(Object.assign({}, options, { newEnc: c.enc, newBom: c.bom, newEol: c.eol })); keep(); } focusView(); }); break;
        case "keys": picker.pick(I18n.tr("Đổi phím tắt…"), C.COMMANDS.map(c => ({ id: c.id, name: I18n.tr(c.name), sub: c.sub ? I18n.tr(c.sub) : "", hint: C.keyName(c) })), c => { if (c) keyer.ask(c.id); else focusView(); }); break;
        case "keysReset": option("keys", {}); say(I18n.tr("Đã đưa phím tắt về mặc định")); break;
        case "new": add(); break;
        case "open": choose(); break;
        case "save": save(d, false); break;
        case "saveAs": saveAs(d); break;
        case "saveAll": for (const x of docs) if (x.changed && x.file) x.save("", false); break;
        case "reload": if (d.file) { if (d.changed) { d.warn(); say(I18n.tr("Còn thay đổi chưa lưu")); } else d.reload(); } break;
        case "close": close(current); break;
        case "quit": quit(); break;
        case "nextTab": pick((current + 1) % docs.length); focusView(); break;
        case "prevTab": pick((current + docs.length - 1) % docs.length); focusView(); break;
        case "split": split = !split; pane = 0; if (!split && pair) stopCompare(); focusView(); break;
        case "other": split = true; keys = [keys[0], pane === 1 ? "" : d.key]; if (pane === 0) { const o = docs.find(x => x !== d); if (o) keys = [o.key, d.key]; pane = 1; } focusView(); break;
        case "symbols": panel(id); break;
        case "wrap": case "hidden": case "map": case "suggest": option(id, !options[id]); focusView(); break;
        case "bigger": option("zoom", options.zoom + 1); break;
        case "smaller": option("zoom", options.zoom - 1); break;
        case "normal": option("zoom", 0); break;
        case "palette": picker.pick(I18n.tr("Mọi lệnh"), C.COMMANDS.map(c => ({ id: c.id, name: I18n.tr(c.name), sub: c.sub ? I18n.tr(c.sub) : "", hint: C.keyName(c) || I18n.tr(c.sub || C.GROUPS[c.group]), check: !!stateOf(c.id).check })), c => { if (c) win.run(c.id); else win.focusView(); }); break;
        case "find": if (text) finder.begin(false); break;
        case "replace": if (text) finder.begin(true); break;
        case "findNext": if (finder.query.ok) finder.go(false); else finder.begin(false); break;
        case "findPrev": if (finder.query.ok) finder.go(true); else finder.begin(false); break;
        case "findTabs": files.tabs = true; files.begin(d.file ? E.dirOf(d.file) : Paths.home, text ? v.chosen() : ""); break;
        case "findFiles": files.tabs = false; files.begin(d.file ? E.dirOf(d.file) : Paths.home, text ? v.chosen() : ""); break;
        case "goto": if (text) picker.ask(I18n.tr("Đi tới dòng") + " (1–" + d.buf.lines.length + ")", "", t => { const m = /^\s*(\d+)(?:\s*[:,]\s*(\d+))?/.exec(t ?? ""); if (m) v.select({ a: { l: Number(m[1]) - 1, c: Number(m[2] || 1) - 1 }, b: { l: Number(m[1]) - 1, c: Number(m[2] || 1) - 1 } }); win.focusView(); }); break;
        case "column": if (text) picker.ask(I18n.tr("Chữ, hoặc số đầu:bước (vd 1:1, 001)"), "", t => { if (t) v.act("column:", t); win.focusView(); }); break;
        case "encoding": if (text) picker.pick(I18n.tr("Đổi bảng mã khi lưu"), codes(d), c => { if (c) d.setCode(c.id, c.bom); win.focusView(); }); break;
        case "readAs": if (text && d.file) { if (d.changed) { say(I18n.tr("Còn thay đổi chưa lưu")); break; } picker.pick(I18n.tr("Đọc lại bằng bảng mã khác"), codes(d).filter(c => !c.bom || c.id !== "UTF-8"), c => { if (c) d.readAs(c.id); win.focusView(); }); } break;
        case "eol": if (text) picker.pick(I18n.tr("Đổi kiểu xuống dòng"), [["\r\n", "CRLF (Windows)"], ["\n", "LF (Linux, macOS)"], ["\r", "CR (Mac OS 9)"]].map(e => ({ id: e[0], name: e[1], check: !d.buf.mixed && d.buf.eol === e[0] })), c => { if (c) d.setEol(c.id); win.focusView(); }); break;
        case "language": if (text) picker.pick(I18n.tr("Ngôn ngữ tô màu"), [{ id: "", name: I18n.tr("Theo tên tệp") }, { id: "text", name: I18n.tr("Chữ thường, không tô màu") }].concat(EditLang.js.list()).map(l => ({ id: l.id, name: l.name, check: l.id === d.chosenLang })), c => { if (c) d.setLang(c.id); win.focusView(); }); break;
        case "hex": if (d.binary) say(reasons.binary); else if (d.file && !d.changed) { d.flip(); focusView(); } else say(I18n.tr("Lưu tệp trước đã")); break;
        case "hash": if (text) sums(); break;
        case "count": if (text) { const n = X.count(v.chosen() || T.text(d.buf)); say(n.letters + " " + I18n.tr("chữ") + " · " + n.words + " " + I18n.tr("từ") + " · " + n.lines + " " + I18n.tr("dòng")); } break;
        case "compare": if (text) compare(); break;
        case "compareStop": stopCompare(); break;
        case "diffNext": nextDifference(1); break;
        case "diffPrev": nextDifference(-1); break;
        case "diffPushRight": applyDiffHunk("a->b"); break;
        case "diffPushLeft": applyDiffHunk("b->a"); break;
        case "diffFolders": diffTools.showMode("folders"); break;
        case "diffGit": diffTools.showMode("git"); break;
        case "diffMerge3": diffTools.showMode("merge"); break;
        case "record": if (recording) { recording = false; keep(); say(I18n.tr("Đã ghi macro") + ": " + macro.length); } else { macro = []; recording = true; } break;
        case "play": play(1); break;
        case "playMany": picker.ask(I18n.tr("Phát bao nhiêu lần?"), "10", t => { const n = parseInt(t ?? "", 10); if (n > 0) win.play(Math.min(n, 10000)); win.focusView(); }); break;
        }
    }
    function codes(d: var): var {
        const out = [];
        for (const e of E.ENCODINGS) {
            out.push({ id: e, bom: e.indexOf("UTF-16") === 0, name: e, hint: e === "TCVN" ? "TCVN 5712 (ABC)" : E.REGIONS[e] ? I18n.tr(E.REGIONS[e]) : "", check: d.enc === e && (d.bom === (e.indexOf("UTF-16") === 0)) });
            if (e === "UTF-8") out.push({ id: e, bom: true, name: "UTF-8 BOM", hint: "", check: d.enc === e && d.bom });
        }
        return out;
    }

    onClosed: quit()
    onKeysChanged: keep()
    onSplitChanged: keep()

    Component { id: maker; EditDoc {} }
    Component { id: floater; EditFloat { options: win.options; name: win.nameOf(doc) } }
    EditJob { id: job }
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
        stdout: StdioCollector { onStreamFinished: win.showSums(text) }
    }
    Connections { target: win.pair ? win.docOf(win.pair[0]) : null; function onRevChanged(): void { again.restart(); } }
    Connections { target: win.pair ? win.docOf(win.pair[1]) : null; function onRevChanged(): void { again.restart(); } }
    Timer { id: again; interval: 400; onTriggered: win.compareNow() }
    Timer { id: noteTimer; interval: 4000; onTriggered: win.note = "" }
    Timer { interval: 30000; running: win.leaving; onTriggered: { win.leaving = false; win.visible = true; win.say(win.reasons.failed); } }
    IpcHandler {
        target: "editor"
        function openFile(path: string): string { if (win.leaving || path[0] !== "/") return "no"; if (win.loaded) win.openFile(path); else win.waiting = win.waiting.concat([path]); return "ok"; }
        function run(id: string): string { if (!C.COMMANDS.some(c => c.id === id)) return "no"; win.run(id); return "ok"; }
        function raise(): string { if (win.leaving) return "no"; raiser.running = true; return "ok"; }
        function state(): string {
            const v = win.view;
            return JSON.stringify({ tabs: win.docs.map(d => ({ name: win.nameOf(d), changed: d.changed, kept: d.kept, outside: d.outside, enc: d.enc, lines: d.buf.lines.length, eol: E.eolName(d.buf.eol), lang: d.lang, hex: d.hex, folds: d.buf.folds.length, pinned: d.pinned, tint: d.tint, locked: d.locked, tail: d.tail, tints: d.buf.tints.length, news: T.news(d.buf).length, marks: d.buf.marks.length })), pane: win.pane, macro: win.macro.length, differences: win.differences.length, matches: finder.count, results: files.results.length, options: win.options, current: win.current, split: win.split, carets: v && v.carets ? v.carets.map(k => [k.h.l, k.h.c]) : [], top: v && v.carets ? v.topLine : 0, note: win.note });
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
        FocusKeeper {}
        Keys.onPressed: e => {
            if (closer.open || picker.open || menus.open || keyer.open) return;
            const k = e.key, ctrl = !!(e.modifiers & Qt.ControlModifier);
            const name = C.nameOfKey(k, !!(e.modifiers & Qt.ShiftModifier));
            const id = name && (ctrl || /^f\d/.test(name)) ? C.forKey(name, ctrl, !!(e.modifiers & Qt.ShiftModifier), !!(e.modifiers & Qt.AltModifier)) : "";
            if (ctrl && k >= Qt.Key_1 && k <= Qt.Key_9) { win.pick(Math.min(win.docs.length - 1, k - Qt.Key_1)); win.focusView(); e.accepted = true; }
            else if (id && !C.inView(id)) { win.run(id); e.accepted = true; }
        }

        Item {
            anchors.fill: parent
            enabled: !win.modal

            EditTabs {
                id: tabs
                anchors { left: parent.left; right: parent.right; top: parent.top; leftMargin: Theme.spacing.small; rightMargin: Theme.spacing.small }
                docs: win.docs
                current: win.current
                onPicked: i => { win.pick(i); win.focusView(); }
                onClosing: i => win.close(i)
                onAdding: win.add()
                nameOf: win.nameOf
                visible: !win.calm
                height: win.calm ? 0 : implicitHeight
                onMoving: (from, to) => win.order(B.moved(win.docs, from, to))
                onMenu: (i, x, y) => { win.pick(i); menus.show(C.tabMenu(), x, y); }
            }
            StyledRect {
                id: bar
                visible: win.options.bar && !win.calm
                anchors { left: parent.left; right: parent.right; top: tabs.bottom }
                height: visible ? 28 : 0
                radius: 0
                color: Theme.colors.m3surfaceContainer
                Row {
                    anchors { left: parent.left; leftMargin: Theme.padding.small; top: parent.top; bottom: parent.bottom }
                    Repeater {
                        id: heads
                        model: Object.keys(C.GROUPS)
                        Rectangle {
                            id: head
                            required property string modelData
                            width: label.implicitWidth + 20
                            height: parent.height
                            radius: 5
                            color: menus.open && menus.group === modelData || headArea.containsMouse ? Qt.alpha(Theme.colors.m3primary, 0.14) : "transparent"
                            StyledText { id: label; anchors.centerIn: parent; text: I18n.tr(C.GROUPS[head.modelData]); marquee: false }
                            MouseArea { id: headArea; anchors.fill: parent; hoverEnabled: true; onPressed: win.openMenu(head.modelData, head) }
                        }
                    }
                }
            }
            StyledRect {
                id: tools
                visible: !win.calm
                anchors { left: parent.left; right: parent.right; top: bar.bottom }
                height: visible ? 44 : 0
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
                docs: win.docs
                io: win.io
                nameOf: win.nameOf
                ask: (title, items, done) => picker.pick(title, items, done)
                onSaid: text => win.say(text)
                onInside: (key, line, query) => {
                    win.pick(win.docs.findIndex(d => d.key === key));
                    if (!win.view || !win.view.act) return;
                    win.view.select({ a: { l: line, c: 0 }, b: { l: line, c: 0 } });
                    win.view.act("seek:", [query.text, query, false]);
                    win.focusView();
                }
                onGone: win.focusView()
                onChosen: (path, line, query) => {
                    win.openFile(path);
                    win.jump = { path, line, query };
                    win.jumpNow();
                }
            }
            DocsPanel {
                visible: win.options.docs && !win.calm
                anchors { left: parent.left; top: finder.bottom; bottom: files.top }
                width: symbols.width
                docs: visible ? win.docs : []
                current: win.current
                nameOf: win.nameOf
                tints: B.TINTS
                onPicked: i => { win.pick(i); win.focusView(); }
                onClosing: i => win.close(i)
                onMenu: (i, x, y) => { win.pick(i); menus.show(C.tabMenu(), x, y); }
            }
            TreePanel {
                id: tree
                visible: win.options.files && !win.calm
                anchors { left: parent.left; top: finder.bottom; bottom: files.top }
                width: symbols.width
                io: win.io
                folder: win.options.tree
                shownFile: win.doc ? win.doc.file : ""
                onChosen: path => win.openFile(path)
                onChoosing: win.pickTree()
            }
            SymbolPanel {
                id: symbols
                visible: win.options.symbols && !win.calm
                anchors { left: parent.left; top: finder.bottom; bottom: files.top }
                width: !win.calm && (win.options.symbols || win.options.docs || win.options.files) ? 220 : 0
                doc: win.doc
                line: win.view && win.view.main ? win.view.main.h.l : 0
                onChosen: l => { win.view.select({ a: { l, c: 0 }, b: { l, c: 0 } }); win.focusView(); }
            }
            MapStrip {
                id: strip
                visible: win.options.map && !win.calm && !!view
                anchors { right: parent.right; top: finder.bottom; bottom: files.top }
                width: visible ? 110 : 0
                view: win.options.map && win.view && win.view.act ? win.view : null
            }
            DiffTools {
                id: diffTools
                win: win
                anchors { left: symbols.right; right: strip.left; top: finder.bottom }
            }
            Item {
                id: body
                anchors { left: symbols.right; right: strip.left; top: diffTools.bottom; bottom: files.top }
                Component {
                    id: hexPane
                    HexView { file: win.doc ? win.doc.file : "" }
                }
                Loader {
                    id: leftView
                    active: !!win.leftDoc
                    width: win.triple ? Math.floor((parent.width - 2) / 3) : (win.split ? Math.floor((parent.width - 1) / 2) : parent.width)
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
                        inline: win.spansFor(0)
                        onActiveChanged: if (active) win.pane = 0
                        onKey: id => win.run(id)
                        onMenu: (x, y) => { const p = mapToItem(null, x, y); menus.show(C.textMenu(), p.x, p.y); }
                        onSaid: text => win.say(text)
                        onScrolled: win.follow(0)
                        onRan: (id, arg) => { if (win.recording && !win.playing) win.macro = win.macro.concat([[id, arg ?? null]]); }
                    }
                }
                Rectangle { visible: win.split; x: leftView.width; width: 1; height: parent.height; color: Theme.colors.m3outlineVariant }
                Loader {
                    id: midView
                    active: win.triple && !!win.midDoc
                    x: leftView.width + 1
                    width: win.triple ? Math.floor((parent.width - 2) / 3) : 0
                    height: parent.height
                    sourceComponent: win.midDoc && win.midDoc.hex ? hexPane : midPane
                    onLoaded: win.focusView()
                }
                Component {
                    id: midPane
                    EditView {
                        doc: win.midDoc
                        side: 2
                        options: win.options
                        query: finder.open ? finder.query : null
                        diff: win.kindFor(2)
                        inline: win.spansFor(2)
                        onActiveChanged: if (active) win.pane = 2
                        onKey: id => win.run(id)
                        onMenu: (x, y) => { const p = mapToItem(null, x, y); menus.show(C.textMenu(), p.x, p.y); }
                        onSaid: text => win.say(text)
                        onScrolled: win.follow(2)
                        onRan: (id, arg) => { if (win.recording && !win.playing) win.macro = win.macro.concat([[id, arg ?? null]]); }
                    }
                }
                Rectangle { visible: win.triple; x: midView.x + midView.width; width: 1; height: parent.height; color: Theme.colors.m3outlineVariant }
                Loader {
                    id: right
                    active: win.split && !!win.rightDoc
                    x: win.triple ? midView.x + midView.width + 1 : leftView.width + 1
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
                        inline: win.spansFor(1)
                        onActiveChanged: if (active) win.pane = 1
                        onKey: id => win.run(id)
                        onMenu: (x, y) => { const p = mapToItem(null, x, y); menus.show(C.textMenu(), p.x, p.y); }
                        onSaid: text => win.say(text)
                        onScrolled: win.follow(1)
                        onRan: (id, arg) => { if (win.recording && !win.playing) win.macro = win.macro.concat([[id, arg ?? null]]); }
                    }
                }
            }
            StyledRect {
                id: status
                anchors { left: parent.left; right: parent.right; bottom: parent.bottom }
                visible: !win.calm || win.note !== ""
                height: visible ? 28 : 0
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
                            return [["fileLock", d.writable ? "" : I18n.tr("Chỉ đọc")], ["lock", d.locked && !d.tail ? I18n.tr("Đang khoá") : ""], ["tail", d.tail ? I18n.tr("Đang theo dõi") : ""], ["", win.recording ? I18n.tr("Đang ghi macro") : ""], ["", v.carets.length > 1 ? v.carets.length + " " + I18n.tr("con trỏ") : ""],
                                ["goto", I18n.tr("Dòng") + " " + (h.l + 1) + ", " + I18n.tr("cột") + " " + (h.c + 1)], ["count", b.lines.length + " " + I18n.tr("dòng")],
                                ["language", EditLang.js.LANGS[d.lang].name || I18n.tr("Chữ thường")], ["eol", b.mixed ? I18n.tr("Xuống dòng lẫn lộn") : E.eolName(b.eol)], ["encoding", E.encName(d.enc, d.bom)]].filter(x => x[1]);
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
        }
        PickList { id: picker }
        EditMenu {
            id: menus
            property string group: ""
            state2: win.stateOf
            onPicked: id => win.run(id)
            onClosed: { group = ""; win.focusView(); }
        }
        KeyDialog {
            id: keyer
            onAnswered: (id, key) => { if (key !== null) win.option("keys", C.withKey(win.options.keys, id, key)); win.focusView(); }
        }
        CloseDialog {
            id: closer
            onAnswered: what => {
                const d = win.toClose;
                if (what === "save") win.save(d, false);
                else { win.toClose = null; if (what === "drop" && d) { win.drop(d); win.closeNext(); } else win.queue = []; }
                win.focusView();
            }
        }
    }
}
