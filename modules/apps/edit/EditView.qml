import QtQuick
import Quickshell
import qs.theme
import qs.services
import "../../../lib/textbuf.js" as T
import "../../../lib/editcmds.js" as C
import "../../../lib/editfind.js" as F
import "../../../lib/edittools.js" as E
import "../../../lib/editor.js" as E2

FocusScope {
    id: view

    required property var doc
    property int side: 0
    property var options: ({})
    property var query: null
    property var diff: null
    property var inline: null
    property var carets: [T.caret(0, 0)]
    property int topLine: 0
    property int topRow: 0
    property real shift: 0
    property int leftCell: 0
    readonly property int tab: options.tab || 4
    readonly property bool hidden: !!options.hidden
    property var anchor: null
    property var pathOffers: null
    readonly property bool active: sink.activeFocus
    readonly property var main: T.main(carets)
    readonly property int count: doc.live.buf.lines.length
    readonly property font font: Qt.font({ family: Theme.monoFamily, pixelSize: Math.max(6, Theme.fontSize.normal + (options.zoom || 0)) })
    readonly property real cell: Math.max(1, zeros.advanceWidth / 100)
    readonly property real lineHeight: Math.ceil(metrics.height * 1.25)
    readonly property int pad: 6
    readonly property real gutter: Math.ceil(cell * Math.max(3, String(count).length)) + 34
    readonly property int rows: Math.max(1, Math.floor(height / lineHeight))
    readonly property int cells: Math.max(1, Math.floor((width - gutter - pad * 2 - 12) / cell))
    readonly property int wrap: options.wrap ? cells : 0
    readonly property var layout: laid(doc.live.buf, { l: topLine, n: topRow }, rows + 2, wrap)
    readonly property var last: T.walk(doc.live.buf, { l: doc.live.buf.lines.length - 1, n: T.breaks(doc.live.buf.lines[doc.live.buf.lines.length - 1], wrap).length - 1 }, 1 - rows, wrap)
    readonly property var pair: active ? T.bracket(doc.live.buf, main.h) : []
    property bool blink: true
    property var offers: []
    property int offer: 0
    signal ran(string id, var arg)
    signal key(string id)
    signal scrolled()
    signal said(string text)
    signal menu(real x, real y)
    signal paths(string before)

    clip: true
    onTabChanged: { T.setTab(tab); show(); }

    function laid(b: var, at: var, n: int, w: int): var { T.setTab(tab); return T.layout(b, at, n, w); }
    function take(): void {
        const v = doc.views[side] ?? { carets: [], top: 0 };
        carets = T.clamp(doc.buf, v.carets);
        topLine = Math.min(v.top, doc.buf.lines.length - 1);
        topRow = 0; shift = 0; leftCell = 0;
        offers = [];
        settle();
    }
    function remember(): void {
        const v = doc.views.slice();
        v[side] = { carets, top: topLine };
        doc.views = v;
    }
    function settle(): void {
        const w = last;
        if (topLine > w.l || topLine === w.l && topRow > w.n) { topLine = w.l; topRow = w.n; shift = 0; }
        else if (topLine === w.l && topRow === w.n) shift = 0;
        else if (T.foldOver(doc.buf, topLine)) { topLine = T.foldOver(doc.buf, topLine).a; topRow = 0; }
    }
    function put(next: var, edited: bool): bool {
        if (!next) return false;
        carets = next;
        blink = true;
        blinker.restart();
        if (edited) doc.touched();
        show();
        remember();
        return true;
    }
    function show(): void {
        const h = main.h, line = doc.buf.lines[h.l];
        if (T.unfoldAt(doc.buf, h.l)) doc.fresh();
        const n = T.rowOf(line, h.c, wrap);
        if (h.l < topLine || h.l === topLine && (n < topRow || n === topRow && shift > 0)) { topLine = h.l; topRow = n; shift = 0; }
        else if (!T.layout(doc.buf, { l: topLine, n: topRow }, rows, wrap).some(r => r.l === h.l && r.n === n)) {
            const far = Math.abs(h.l - topLine) > rows * 2 ? Math.floor(rows / 2) : rows - 1;
            const w = T.walk(doc.buf, { l: h.l, n }, -far, wrap);
            topLine = w.l; topRow = w.n; shift = 0;
        }
        if (wrap) leftCell = 0;
        else {
            const x = T.seen(line, h.c);
            if (x < leftCell) leftCell = Math.max(0, x - 8);
            else if (x > leftCell + cells - 1) leftCell = x - cells + 9;
        }
        settle();
        scrolled();
    }
    function scroll(by: real): void {
        const total = shift + by, n = Math.floor(total);
        const w = T.walk(doc.buf, { l: topLine, n: topRow }, n, wrap);
        topLine = w.l; topRow = w.n;
        shift = w.left && by < 0 ? 0 : total - n;
        offers = [];
        settle();
        remember();
        scrolled();
    }
    function goLine(l: real): void { topLine = Math.max(0, Math.min(count - 1, Math.floor(l))); topRow = 0; shift = 0; settle(); }
    function mark(l: int): void { T.toggleMark(doc.buf, l); doc.fresh(); }
    function fold(l: int): void { T.toggleFold(doc.buf, l); doc.fresh(); carets = T.clamp(doc.buf, carets.map(k => T.foldOver(doc.buf, k.h.l) ? T.caret(l, doc.buf.lines[l].length) : k)); settle(); }
    function select(r: var): void { if (r) put(T.clamp(doc.buf, [{ a: r.a, h: r.b, x: -1 }]), false); }
    function tokensOf(l: int): var {
        const b = doc.live.buf;
        return doc.lang === "text" ? [] : EditLang.js.tokens(doc.lang, b.lines[l], EditLang.js.stateAt(doc.states, b.lines, l)).list;
    }
    function hitsOf(line: string): var { return F.hits(query, line); }
    function kindOf(l: int): string { return diff ? diff(l) : ""; }
    function spansOf(l: int): var { return inline ? inline(l) : []; }
    function place(p: var): var {
        const r = layout.findIndex(x => x.l === p.l && p.c >= x.c && (p.c < x.e || !x.more));
        if (r < 0) return { x: -200, y: -200 };
        return { x: Math.round((T.seen(doc.live.buf.lines[p.l] ?? "", p.c) - layout[r].x - leftCell) * cell) + pad, y: (r - shift) * lineHeight };
    }
    function spot(x: real, y: real): var {
        const r = layout[Math.max(0, Math.min(layout.length - 1, Math.floor(y / lineHeight + shift)))] ?? { l: 0, x: 0, e: 0, more: false };
        const cellAt = Math.max(0, (x - gutter - pad) / cell) + leftCell + r.x;
        const line = doc.buf.lines[r.l], c = T.unseen(line, cellAt);
        return { l: r.l, c: r.more && c >= r.e ? T.prevCol(line, r.e) : c, over: wrap ? 0 : Math.max(0, Math.round(cellAt) - T.seen(line, line.length)) };
    }
    function chosen(): string { return T.textIn(doc.buf, T.from(main), T.to(main)); }
    function swap(fn: var, name: string): bool {
        const none = carets.every(T.empty), list = none ? T.all(doc.buf) : carets;
        if (list.some(k => fn(T.textIn(doc.buf, T.from(k), T.to(k)), 0) === null)) { said(I18n.tr("Phần chữ này không đúng dạng")); return false; }
        return put(T.replaceEach(doc.buf, list, fn, false), true);
    }
    function hintParams(): void {
        const b = doc.buf, h = main.h, open = T.enclosing(b, h), at = open.length ? open[0] : h;
        const name = T.textIn(b, T.from(T.wordAt(b, { l: at.l, c: Math.max(0, at.c - 1) })), T.to(T.wordAt(b, { l: at.l, c: Math.max(0, at.c - 1) })));
        const found = name.trim() ? EditLang.js.symbols(doc.lang, b.lines, 5000).find(x => x.name.split(/[.:]/).pop() === name) : null;
        said(found ? b.lines[found.l].trim() : I18n.tr("Không thấy khai báo của hàm này trong tệp"));
    }
    function same(everywhere: bool, how: string): void {
        if (T.empty(main)) { put(T.tidy(carets.slice(0, -1).concat(T.wordAt(doc.buf, main.h))), false); if (!everywhere) return; }
        const q = F.compile(chosen(), { caseful: how.indexOf("i") < 0, whole: how.indexOf("w") >= 0 });
        if (!q.ok) return;
        if (everywhere) { const all = F.all(q, doc.buf.lines, { limit: 5000 }); if (all.length) put(T.clamp(doc.buf, all.map(r => ({ a: r.a, h: r.b, x: -1 }))), false); return; }
        const r = F.next(q, doc.buf.lines, T.to(main));
        if (r) put(T.tidy(carets.concat({ a: r.a, h: r.b, x: -1 })), false);
    }
    function offerPaths(before: string, list: var): void {
        const now = E2.pathBefore(doc.buf.lines[main.h.l], main.h.c);
        if (now !== before || !list.length) return;
        pathOffers = before.slice(before.lastIndexOf("/") + 1);
        offers = list.slice(0, 12);
        offer = 0;
    }
    function offerWords(asked: bool): void {
        offers = [];
        pathOffers = null;
        if (!active || carets.length > 1 || !T.empty(main) || sink.preeditText !== "") return;
        const p = EditLang.js.prefixAt(doc.buf.lines[main.h.l], main.h.c);
        if (!asked && (p.length < 3 || doc.lang === "text" || !options.suggest)) return;
        offers = EditLang.js.words(doc.lang, doc.buf.lines, main.h.l, p, 10);
        offer = 0;
    }
    function accept(i: int): void {
        const w = offers[i], p = EditLang.js.prefixAt(doc.buf.lines[main.h.l], main.h.c);
        const before = pathOffers;
        offers = [];
        pathOffers = null;
        if (w) act("retype:", [before ?? p, w]);
    }
    function act(id: string, arg: var): bool {
        if (!doc.ready) return false;
        if (doc.locked && C.writes(id)) { said(I18n.tr("Tab này đang khoá, không sửa được")); return false; }
        const done = go(id, arg);
        if (C.kept(id)) ran(id, arg);
        return done;
    }
    function go(id: string, arg: var): bool {
        const b = doc.buf, at = id.indexOf(":"), kind = at < 0 ? id : id.slice(0, at), what = at < 0 ? "" : id.slice(at + 1);
        const lang = EditLang.js.LANGS[doc.lang] || {};
        if (id !== "complete") offers = [];
        switch (kind) {
        case "move": return put(T.move(b, carets, what, false, Math.max(1, rows - 1), wrap), false);
        case "extend": return put(T.move(b, carets, what, true, Math.max(1, rows - 1), wrap), false);
        case "erase": return put(T.erase(b, carets, what), true);
        case "scroll": scroll(Number(what)); return true;
        case "insert": return put(T.insert(b, carets, arg), true);
        case "retype": return put(T.retype(b, carets, arg[0], arg[1]), true);
        case "pairs": return put(T.replaceEach(b, carets, t => arg[0] + t + arg[1], false), true);
        case "wrapRows": return put(T.rewrite(b, carets, l => E.wrapped(l, arg)), true);
        case "seek": { const r = F.next(F.compile(arg[0], arg[1]), b.lines, arg[2] ? T.from(main) : T.to(main), arg[2]); select(r); return !!r; }
        case "column": { const list = E.sequence(arg, carets.length), order = carets.slice().sort((p, q) => p.h.l - q.h.l || p.h.c - q.h.c); return put(T.replaceEach(b, order, (t, i) => list[i], false), true); }
        case "line": return put(T.rewrite(b, carets, l => E.LINES[what](l, tab)), true);
        case "case": return put(T.replaceEach(b, carets, E.CASES[what], true), true);
        case "code": return swap(E.CODES[what], what);
        case "json": return swap(t => E.jsonPretty(t), "");
        case "jsonSmall": return swap(t => E.jsonSmall(t), "");
        case "xml": return swap(t => E.xmlPretty(t), "");
        case "newline": return put(options.autoIndent === false ? T.insert(b, carets, "\n") : T.newline(b, carets), true);
        case "tab": case "indent": return put(T.indent(b, carets, !!options.spaces), true);
        case "outdent": return put(T.outdent(b, carets), true);
        case "single": if (carets.length < 2 && T.empty(main)) return false; return put([T.caret(main.h.l, main.h.c)], false);
        case "undo": return put(T.undo(b), true);
        case "redo": return put(T.redo(b), true);
        case "copy": { const t = T.copied(b, carets); if (t) Quickshell.clipboardText = t; return true; }
        case "cut": { const t = T.copied(b, carets); if (t) Quickshell.clipboardText = t; return put(T.cut(b, carets), true); }
        case "paste": { const t = Quickshell.clipboardText; return t ? put(T.insert(b, carets, t), true) : false; }
        case "all": carets = T.all(b); remember(); return true;
        case "sameNext": same(false, what); return true;
        case "sameAll": same(true, what); return true;
        case "sameUndo": return carets.length > 1 ? put(carets.slice(0, -1), false) : false;
        case "sameSkip": { if (T.empty(main)) return false; const r = F.next(F.compile(chosen(), { caseful: true }), b.lines, T.to(main)); return r ? put(T.tidy(carets.slice(0, -1).concat({ a: r.a, h: r.b, x: -1 })), false) : false; }
        case "begin": case "beginColumn": {
            const from = anchor && T.clamp(b, [{ a: anchor, h: anchor, x: -1 }])[0].h;
            if (!from) { anchor = main.h; said(I18n.tr("Đánh dấu chỗ bắt đầu, chạy lại lệnh ở chỗ kết thúc")); return true; }
            anchor = null;
            return put(T.clamp(b, kind === "begin" ? [{ a: from, h: main.h, x: -1 }] : T.column(b, from, main.h)), false);
        }
        case "caretUp": return put(T.addRow(b, carets, -1), false);
        case "caretDown": return put(T.addRow(b, carets, 1), false);
        case "caretEnds": return put(T.clamp(b, T.rowsOf(carets).map(l => T.caret(l, b.lines[l].length))), false);
        case "comment": case "commentOn": case "commentOff": {
            const want = kind === "comment" ? undefined : kind === "commentOn";
            if (!lang.line && !lang.block) return false;
            return put(T.rewrite(b, carets.map(k => T.empty(k) ? { a: { l: k.h.l, c: 0 }, h: { l: k.h.l, c: Math.max(1, b.lines[k.h.l].length) }, x: -1 } : k), l => lang.line ? E.commentLines(l, lang.line, want) : E.commentBlock(l.join("\n"), lang.block, want).split("\n")), true);
        }
        case "blockOn": case "blockOff": return lang.block ? put(T.replaceEach(b, carets, t => E.commentBlock(t, lang.block, kind === "blockOn"), true), true) : false;
        case "commentBlock": return lang.block ? put(T.replaceEach(b, carets, t => E.commentBlock(t, lang.block), true), true) : false;
        case "duplicate": return put(T.duplicate(b, carets), true);
        case "dropRows": return put(T.dropRows(b, carets), true);
        case "rowAbove": case "rowBelow": return put(T.blankRow(b, carets, kind === "rowBelow"), true);
        case "pickedHide": return T.empty(main) ? false : put(T.replaceEach(b, carets, t => E.redacted(t), false), true);
        case "rowsUp": return put(T.moveRows(b, carets, -1), true);
        case "rowsDown": return put(T.moveRows(b, carets, 1), true);
        case "bracket": return pair.length ? put([T.caret(pair[1].l, pair[1].c)], false) : false;
        case "pairSelect": {
            const two = pair.length ? pair : T.enclosing(b, main.h);
            if (!two.length) return false;
            const k = { a: two[0], h: two[1], x: -1 }, f = T.from(k);
            return put(T.clamp(b, [{ a: { l: f.l, c: f.c + 1 }, h: T.to(k), x: -1 }]), false);
        }
        case "pickedNext": case "pickedPrev": {
            const t = T.empty(main) ? T.textIn(b, T.from(T.wordAt(b, main.h)), T.to(T.wordAt(b, main.h))) : chosen();
            return t.trim() ? go("seek:", [t, { caseful: true }, kind === "pickedPrev"]) : false;
        }
        case "markFlip": T.flipMarks(b); doc.fresh(); return true;
        case "markCopy": if (!b.marks.length) return false; Quickshell.clipboardText = T.markedText(b); said(I18n.tr("Đã chép")); return true;
        case "markCut": if (!b.marks.length) return false; Quickshell.clipboardText = T.markedText(b); return put(T.dropMarked(b, carets, false), true);
        case "markDrop": case "markKeep": return put(T.dropMarked(b, carets, kind === "markKeep"), true);
        case "markPaste": { const t = Quickshell.clipboardText; return t ? put(T.fillMarked(b, carets, t), true) : false; }
        case "newsNext": case "newsPrev": { const l = T.nextMark(b, main.h.l, kind === "newsNext" ? 1 : -1, T.news(b)); return l >= 0 ? put([T.caret(l, 0)], false) : false; }
        case "newsClear": T.clearNews(b); doc.fresh(); return true;
        case "tint": case "tintOne": {
            const k = T.empty(main) ? T.wordAt(b, main.h) : main, t = T.textIn(b, T.from(k), T.to(k));
            if (!t.trim()) return false;
            T.tint(b, kind === "tintOne" ? [{ a: T.from(k), b: T.to(k) }] : F.all(F.compile(t, { caseful: true, whole: T.empty(main) }), b.lines, { limit: 100000 }), Number(what));
            doc.fresh();
            return true;
        }
        case "tintOff": T.untint(b, Number(what)); doc.fresh(); return true;
        case "tintNext": case "tintPrev": { const t = T.nextTint(b, main.h, Number(what), kind === "tintNext" ? 1 : -1); if (t) select({ a: t.a, b: t.a }); return !!t; }
        case "tintCopy": { const t = T.tintText(b, Number(what)); if (t) { Quickshell.clipboardText = t; said(I18n.tr("Đã chép")); } return !!t; }
        case "params": hintParams(); return true;
        case "hideRows": T.hide(b, carets); doc.fresh(); carets = T.clamp(b, [T.caret(T.foldOver(b, main.h.l)?.a ?? main.h.l, 0)]); show(); return true;
        case "foldLevel": case "unfoldLevel":
            if (kind === "foldLevel") T.foldLevel(b, Number(what)); else T.unfoldLevel(b, Number(what));
            doc.fresh();
            carets = T.clamp(b, carets.map(k => { const f = T.foldOver(b, k.h.l); return f ? T.caret(f.a, 0) : k; }));
            show();
            return true;
        case "mark": mark(main.h.l); return true;
        case "markNext": case "markPrev": { const l = T.nextMark(b, main.h.l, kind === "markNext" ? 1 : -1); return l >= 0 ? put([T.caret(l, 0)], false) : false; }
        case "markClear": b.marks = []; doc.fresh(); return true;
        case "complete": offerWords(true); return true;
        case "fold": { const o = T.canFold(b, main.h.l) ? main.h.l : -1; if (o >= 0) fold(o); return o >= 0; }
        case "foldAll": T.foldAll(b); doc.fresh(); carets = T.clamp(b, carets.map(k => { const f = T.foldOver(b, k.h.l); return f ? T.caret(f.a, 0) : k; })); show(); return true;
        case "unfoldAll": b.folds = []; doc.fresh(); show(); return true;
        }
        return false;
    }
    function pairs(was: string, now: string): bool {
        if (!options.autoPair || now.length !== was.length + 1 || now.indexOf(was) !== 0) return false;
        const ch = now[now.length - 1], close = { "(": ")", "[": "]", "{": "}", "\"": "\"", "'": "'", "`": "`" }[ch], b = doc.buf;
        const nextTo = k => b.lines[k.h.l][k.h.c] ?? "";
        if (/[)\]}"'`]/.test(ch) && carets.every(k => T.empty(k) && nextTo(k) === ch)) { act("move:right", null); return true; }
        if (!close) return false;
        if (carets.some(k => !T.empty(k))) return act("pairs:", [ch, close]);
        const quote = ch === close;
        if (carets.some(k => /[\w$]/.test(nextTo(k)) || quote && /[\w$"'`]/.test(b.lines[k.h.l][k.h.c - 1] ?? ""))) return false;
        act("retype:", [was, now + close]);
        act("move:left", null);
        return true;
    }
    function press(e: var): void {
        const name = C.nameOfKey(e.key, !!(e.modifiers & Qt.ShiftModifier));
        const shift2 = !!(e.modifiers & Qt.ShiftModifier), ctrl = !!(e.modifiers & Qt.ControlModifier), alt = !!(e.modifiers & Qt.AltModifier);
        if (offers.length && !ctrl && !alt) {
            if (name === "up" || name === "down") { offer = (offer + (name === "up" ? offers.length - 1 : 1)) % offers.length; e.accepted = true; return; }
            if (name === "tab" || name === "return") { accept(offer); e.accepted = true; return; }
            if (name === "escape") { offers = []; e.accepted = true; return; }
        }
        C.setKeys(options.keys);
        const id = name ? C.forKey(name, ctrl, shift2, alt) : "";
        e.accepted = id !== "" && !(id === "single" && carets.length < 2 && T.empty(main));
        if (!e.accepted) return;
        if (C.inView(id)) act(id, null);
        else key(id);
    }
    Component.onCompleted: take()
    onDocChanged: take()
    onCaretsChanged: sink.follow()
    onLeftCellChanged: scrolled()
    onWrapChanged: { leftCell = 0; topRow = 0; shift = 0; Qt.callLater(show); }
    onActiveChanged: if (!active) offers = []
    Connections {
        target: view.doc
        function onRevChanged(): void { view.carets = T.clamp(view.doc.buf, view.carets); if (view.topLine >= view.doc.buf.lines.length) view.goLine(view.doc.buf.lines.length); }
        function onReadyChanged(): void { view.take(); }
        function onGrown(): void { view.carets = [T.caret(view.doc.buf.lines.length - 1, 0)]; view.show(); view.remember(); }
    }

    FontMetrics { id: metrics; font: view.font }
    TextMetrics { id: zeros; font: view.font; text: "0".repeat(100) }
    Timer { id: blinker; interval: 530; repeat: true; running: view.active && !Theme.calm; onTriggered: view.blink = !view.blink; onRunningChanged: view.blink = true }
    Timer { id: offerTimer; interval: 150; onTriggered: view.offerWords(false) }

    Rectangle { anchors.fill: parent; color: Theme.colors.m3surface }
    Repeater {
        model: view.rows + 2
        EditRow { pane: view }
    }

    Item {
        x: view.gutter
        width: parent.width - x
        height: parent.height
        clip: true
        Repeater {
            model: view.pair
            Rectangle {
                required property var modelData
                readonly property var at: view.place(modelData)
                x: at.x; y: at.y + 1
                width: view.cell; height: view.lineHeight - 2
                radius: 2
                color: "transparent"
                border { width: 1; color: Theme.colors.m3primary }
            }
        }
        Repeater {
            model: view.carets.length
            Rectangle {
                required property int index
                readonly property var at: view.place((view.carets[index] ?? view.main).h)
                visible: view.active && view.blink && sink.preeditText === ""
                x: at.x - 1
                y: at.y + 1
                width: 2
                height: view.lineHeight - 2
                color: Theme.colors.m3primary
            }
        }
        Rectangle {
            visible: sink.preeditText !== ""
            x: sink.x + sink.beforeCells * view.cell; y: sink.y
            width: Math.max(2, sink.contentWidth - sink.beforeCells * view.cell + 2); height: sink.height
            color: Theme.colors.m3surfaceContainerHighest
        }
        TextInput {
            id: sink
            property string before: ""
            property bool held: false
            readonly property int beforeCells: T.seen(before, before.length)
            readonly property var at: view.place(view.main.h)
            x: at.x - beforeCells * view.cell
            y: at.y
            width: Math.max(40, contentWidth + 8)
            height: view.lineHeight
            focus: true
            font: view.font
            color: preeditText !== "" ? Theme.colors.m3onSurface : "transparent"
            verticalAlignment: TextInput.AlignVCenter
            cursorDelegate: Item {}
            inputMethodHints: Qt.ImhNoPredictiveText | Qt.ImhMultiLine
            function follow(): void {
                if (preeditText !== "" || held) return;
                const now = T.near(view.doc.buf, view.carets);
                if (text !== now) { held = true; text = now; held = false; }
                before = now;
                cursorPosition = now.length;
            }
            function drain(): void {
                if (held || text === before) return;
                const was = before, now = text;
                before = now;
                if (view.doc.locked) { view.act("retype:", [was, now]); held = true; text = was; held = false; before = was; return; }
                if (view.pairs(was, now)) { follow(); return; }
                view.act("retype:", [was, now]);
                offerTimer.restart();
                follow();
            }
            onTextChanged: drain()
            onPreeditTextChanged: if (preeditText === "") Qt.callLater(follow)
            Keys.priority: Keys.BeforeItem
            Keys.onPressed: e => view.press(e)
        }
    }

    Rectangle {
        id: list
        readonly property var at: view.place(view.main.h)
        readonly property bool above: at.y + view.lineHeight + height > view.height
        visible: view.offers.length > 0
        z: 5
        x: Math.max(0, Math.min(view.width - width - 16, view.gutter + at.x))
        y: above ? at.y - height - 2 : at.y + view.lineHeight + 2
        width: 280
        height: words.implicitHeight + 8
        radius: Theme.rounding.small
        color: Theme.colors.m3surfaceContainerHigh
        border { width: 1; color: Theme.colors.m3outlineVariant }
        Column {
            id: words
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: 4 }
            Repeater {
                model: view.offers
                Rectangle {
                    id: word
                    required property string modelData
                    required property int index
                    width: words.width
                    height: view.lineHeight
                    radius: 4
                    color: index === view.offer ? Qt.alpha(Theme.colors.m3primary, 0.24) : "transparent"
                    Text { x: 6; width: parent.width - 12; anchors.verticalCenter: parent.verticalCenter; textFormat: Text.PlainText; text: word.modelData; font: view.font; elide: Text.ElideRight; color: Theme.colors.m3onSurface }
                    MouseArea { anchors.fill: parent; onClicked: view.accept(word.index) }
                }
            }
        }
    }

    MouseArea {
        id: mouse
        property var start: null
        property var held: []
        property bool square: false
        property string unit: ""
        property int clicks: 0
        property real at: 0
        x: view.gutter
        width: view.width - x - 12
        height: view.height
        cursorShape: Qt.IBeamCursor
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
        function whole(p: var): var { return unit === "word" ? T.wordAt(view.doc.buf, p) : unit === "line" ? T.lineAt(view.doc.buf, p.l) : { a: p, h: p, x: -1 }; }
        function follow(px: real, py: real): void {
            const p = view.spot(px + x, py);
            if (square) { view.carets = T.tidy(held.concat(T.column(view.doc.buf, start, p))); return; }
            const a = whole(start), b = whole(p), back = p.l < start.l || p.l === start.l && p.c < start.c;
            view.carets = T.tidy(held.concat({ a: back ? T.to(a) : T.from(a), h: back ? T.from(b) : T.to(b), x: -1 }));
        }
        onPressed: m => {
            sink.forceActiveFocus();
            const now = Date.now(), p = view.spot(m.x + x, m.y);
            if (m.button === Qt.RightButton) {
                const inside = k => !T.empty(k) && (T.from(k).l < p.l || T.from(k).l === p.l && T.from(k).c <= p.c) && (p.l < T.to(k).l || p.l === T.to(k).l && p.c <= T.to(k).c);
                if (!view.carets.some(inside)) view.put([T.caret(p.l, p.c)], false);
                view.menu(m.x + x, m.y);
                return;
            }
            clicks = now - at < 400 && start && start.l === p.l && Math.abs(start.c - p.c) < 2 ? clicks % 3 + 1 : 1;
            at = now;
            unit = clicks === 2 ? "word" : clicks === 3 ? "line" : "";
            held = m.modifiers & Qt.ControlModifier ? view.carets : [];
            square = !!(m.modifiers & Qt.AltModifier) || m.button === Qt.MiddleButton;
            start = m.modifiers & Qt.ShiftModifier ? view.main.a : p;
            follow(m.x, m.y);
        }
        onPositionChanged: m => { if (pressed && !(pressedButtons & Qt.RightButton)) follow(m.x, m.y); }
        onReleased: { view.remember(); view.scrolled(); }
        Timer {
            interval: 40
            repeat: true
            running: mouse.pressed && !(mouse.pressedButtons & Qt.RightButton) && (mouse.mouseY < 0 || mouse.mouseY > mouse.height)
            onTriggered: { view.scroll(mouse.mouseY < 0 ? mouse.mouseY / 40 : (mouse.mouseY - mouse.height) / 40); mouse.follow(mouse.mouseX, mouse.mouseY); }
        }
    }
    WheelHandler {
        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
        onWheel: e => {
            const dy = e.pixelDelta.y ? e.pixelDelta.y / view.lineHeight : e.angleDelta.y / 40, dx = e.pixelDelta.x ? e.pixelDelta.x / view.cell : e.angleDelta.x / 24;
            if (e.modifiers & Qt.ControlModifier) view.key(dy > 0 ? "bigger" : "smaller");
            else if (!view.wrap && (e.modifiers & Qt.ShiftModifier || Math.abs(dx) > Math.abs(dy))) view.leftCell = Math.max(0, view.leftCell - Math.round(dx || dy));
            else view.scroll(-dy);
        }
    }
    MouseArea {
        id: bar
        anchors { right: parent.right; top: parent.top; bottom: parent.bottom }
        width: 12
        visible: view.last.l > 0
        preventStealing: true
        readonly property real knobHeight: Math.max(28, height * view.rows / Math.max(1, view.count))
        function go(y: real): void { view.goLine(Math.max(0, Math.min(1, (y - knobHeight / 2) / Math.max(1, height - knobHeight))) * view.last.l); view.remember(); view.scrolled(); }
        onPressed: m => go(m.y)
        onPositionChanged: m => go(m.y)
        Rectangle {
            x: 3
            y: (bar.height - height) * Math.min(1, view.last.l > 0 ? view.topLine / view.last.l : 0)
            width: 6; height: bar.knobHeight; radius: 3
            color: Theme.colors.m3outline
            opacity: bar.pressed ? 0.9 : 0.5
        }
    }
}
