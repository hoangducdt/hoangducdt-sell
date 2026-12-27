import QtQuick
import Quickshell
import qs.theme
import qs.services
import "../../../lib/textbuf.js" as T
import "../../../lib/editcmds.js" as C
import "../../../lib/editfind.js" as F
import "../../../lib/editlang.js" as L
import "../../../lib/edittools.js" as E

FocusScope {
    id: view

    required property var doc
    property int side: 0
    property var options: ({})
    property var query: null
    property var diff: null
    property var carets: [T.caret(0, 0)]
    property int topLine: 0
    property int topRow: 0
    property real shift: 0
    property int leftCell: 0
    readonly property bool hidden: !!options.hidden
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
    readonly property var layout: T.layout(doc.live.buf, { l: topLine, n: topRow }, rows + 2, wrap)
    readonly property var last: T.walk(doc.live.buf, { l: count - 1, n: T.breaks(doc.live.buf.lines[count - 1], wrap).length - 1 }, 1 - rows, wrap)
    readonly property var pair: active ? T.bracket(doc.live.buf, main.h) : []
    property bool blink: true
    property var offers: []
    property int offer: 0
    signal ran(string id, var arg)
    signal key(string id)
    signal scrolled()
    signal said(string text)

    clip: true

    function take(): void {
        const v = doc.views[side];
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
        return doc.lang === "text" ? [] : L.tokens(doc.lang, b.lines[l], L.stateAt(doc.states, b.lines, l)).list;
    }
    function hitsOf(line: string): var { return F.hits(query, line); }
    function kindOf(l: int): string { return diff ? diff(l) : ""; }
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
    function same(everywhere: bool): void {
        if (T.empty(main)) { put(T.tidy(carets.slice(0, -1).concat(T.wordAt(doc.buf, main.h))), false); if (!everywhere) return; }
        const q = F.compile(chosen(), { caseful: true });
        if (!q.ok) return;
        if (everywhere) { const all = F.all(q, doc.buf.lines, { limit: 5000 }); if (all.length) put(T.clamp(doc.buf, all.map(r => ({ a: r.a, h: r.b, x: -1 }))), false); return; }
        const r = F.next(q, doc.buf.lines, T.to(main));
        if (r) put(T.tidy(carets.concat({ a: r.a, h: r.b, x: -1 })), false);
    }
    function offerWords(asked: bool): void {
        offers = [];
        if (!active || carets.length > 1 || !T.empty(main) || sink.preeditText !== "") return;
        const p = L.prefixAt(doc.buf.lines[main.h.l], main.h.c);
        if (!asked && (p.length < 3 || doc.lang === "text" || !options.suggest)) return;
        offers = L.words(doc.lang, doc.buf.lines, main.h.l, p, 10);
        offer = 0;
    }
    function accept(i: int): void {
        const w = offers[i], p = L.prefixAt(doc.buf.lines[main.h.l], main.h.c);
        offers = [];
        if (w) act("retype:", [p, w]);
    }
    function act(id: string, arg: var): bool {
        if (!doc.ready) return false;
        const done = go(id, arg);
        if (C.kept(id)) ran(id, arg);
        return done;
    }
    function go(id: string, arg: var): bool {
        const b = doc.buf, at = id.indexOf(":"), kind = at < 0 ? id : id.slice(0, at), what = at < 0 ? "" : id.slice(at + 1);
        const lang = L.LANGS[doc.lang] || {};
        if (id !== "complete") offers = [];
        switch (kind) {
        case "move": return put(T.move(b, carets, what, false, Math.max(1, rows - 1), wrap), false);
        case "extend": return put(T.move(b, carets, what, true, Math.max(1, rows - 1), wrap), false);
        case "erase": return put(T.erase(b, carets, what), true);
        case "scroll": scroll(Number(what)); return true;
        case "insert": return put(T.insert(b, carets, arg), true);
        case "retype": return put(T.retype(b, carets, arg[0], arg[1]), true);
        case "seek": { const r = F.next(F.compile(arg[0], arg[1]), b.lines, arg[2] ? T.from(main) : T.to(main), arg[2]); select(r); return !!r; }
        case "column": { const list = E.sequence(arg, carets.length), order = carets.slice().sort((p, q) => p.h.l - q.h.l || p.h.c - q.h.c); return put(T.replaceEach(b, order, (t, i) => list[i], false), true); }
        case "line": return put(T.rewrite(b, carets, E.LINES[what]), true);
        case "case": return put(T.replaceEach(b, carets, E.CASES[what], true), true);
        case "code": return swap(E.CODES[what], what);
        case "json": return swap(t => E.jsonPretty(t), "");
        case "jsonSmall": return swap(t => E.jsonSmall(t), "");
        case "xml": return swap(t => E.xmlPretty(t), "");
        case "newline": return put(T.newline(b, carets), true);
        case "tab": case "indent": return put(T.indent(b, carets), true);
        case "outdent": return put(T.outdent(b, carets), true);
        case "single": if (carets.length < 2 && T.empty(main)) return false; return put([T.caret(main.h.l, main.h.c)], false);
        case "undo": return put(T.undo(b), true);
        case "redo": return put(T.redo(b), true);
        case "copy": { const t = T.copied(b, carets); if (t) Quickshell.clipboardText = t; return true; }
        case "cut": { const t = T.copied(b, carets); if (t) Quickshell.clipboardText = t; return put(T.cut(b, carets), true); }
        case "paste": { const t = Quickshell.clipboardText; return t ? put(T.insert(b, carets, t), true) : false; }
        case "all": carets = T.all(b); remember(); return true;
        case "sameNext": same(false); return true;
        case "sameAll": same(true); return true;
        case "caretUp": return put(T.addRow(b, carets, -1), false);
        case "caretDown": return put(T.addRow(b, carets, 1), false);
        case "caretEnds": return put(T.clamp(b, T.rowsOf(carets).map(l => T.caret(l, b.lines[l].length))), false);
        case "comment": {
            if (!lang.line && !lang.block) return false;
            return put(T.rewrite(b, carets.map(k => T.empty(k) ? { a: { l: k.h.l, c: 0 }, h: { l: k.h.l, c: Math.max(1, b.lines[k.h.l].length) }, x: -1 } : k), l => lang.line ? E.commentLines(l, lang.line) : E.commentBlock(l.join("\n"), lang.block).split("\n")), true);
        }
        case "commentBlock": return lang.block ? put(T.replaceEach(b, carets, t => E.commentBlock(t, lang.block), true), true) : false;
        case "duplicate": return put(T.duplicate(b, carets), true);
        case "dropRows": return put(T.dropRows(b, carets), true);
        case "rowsUp": return put(T.moveRows(b, carets, -1), true);
        case "rowsDown": return put(T.moveRows(b, carets, 1), true);
        case "bracket": return pair.length ? put([T.caret(pair[1].l, pair[1].c)], false) : false;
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
    function press(e: var): void {
        const name = names[e.key] ?? (e.key > 32 && e.key < 127 ? String.fromCharCode(e.key).toLowerCase() : e.key === Qt.Key_Space ? "space" : "");
        const shift2 = !!(e.modifiers & Qt.ShiftModifier), ctrl = !!(e.modifiers & Qt.ControlModifier), alt = !!(e.modifiers & Qt.AltModifier);
        if (offers.length && !ctrl && !alt) {
            if (name === "up" || name === "down") { offer = (offer + (name === "up" ? offers.length - 1 : 1)) % offers.length; e.accepted = true; return; }
            if (name === "tab" || name === "return") { accept(offer); e.accepted = true; return; }
            if (name === "escape") { offers = []; e.accepted = true; return; }
        }
        const id = name ? C.forKey(shift2 && bases[name] ? bases[name] : name, ctrl, shift2, alt) : "";
        e.accepted = id !== "" && !(id === "single" && carets.length < 2 && T.empty(main));
        if (!e.accepted) return;
        if (C.inView(id)) act(id, null);
        else key(id);
    }
    readonly property var bases: ({ "?": "/", "{": "[", "}": "]", ")": "0", "+": "=", "_": "-", "|": "\\" })
    readonly property var names: ({ [Qt.Key_Left]: "left", [Qt.Key_Right]: "right", [Qt.Key_Up]: "up", [Qt.Key_Down]: "down", [Qt.Key_Home]: "home", [Qt.Key_End]: "end", [Qt.Key_PageUp]: "pageup", [Qt.Key_PageDown]: "pagedown",
        [Qt.Key_Return]: "return", [Qt.Key_Enter]: "return", [Qt.Key_Backspace]: "backspace", [Qt.Key_Delete]: "delete", [Qt.Key_Insert]: "insert", [Qt.Key_Tab]: "tab", [Qt.Key_Backtab]: "backtab", [Qt.Key_Escape]: "escape",
        [Qt.Key_F1]: "f1", [Qt.Key_F2]: "f2", [Qt.Key_F3]: "f3", [Qt.Key_F8]: "f8", [Qt.Key_F12]: "f12" })

    Component.onCompleted: take()
    onDocChanged: take()
    onCaretsChanged: sink.follow()
    onWrapChanged: { leftCell = 0; topRow = 0; shift = 0; Qt.callLater(show); }
    onActiveChanged: if (!active) offers = []
    Connections {
        target: view.doc
        function onRevChanged(): void { view.carets = T.clamp(view.doc.buf, view.carets); if (view.topLine >= view.doc.buf.lines.length) view.goLine(view.doc.buf.lines.length); }
        function onReadyChanged(): void { view.take(); }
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
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton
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
            clicks = now - at < 400 && start && start.l === p.l && Math.abs(start.c - p.c) < 2 ? clicks % 3 + 1 : 1;
            at = now;
            unit = clicks === 2 ? "word" : clicks === 3 ? "line" : "";
            held = m.modifiers & Qt.ControlModifier ? view.carets : [];
            square = !!(m.modifiers & Qt.AltModifier) || m.button === Qt.MiddleButton;
            start = m.modifiers & Qt.ShiftModifier ? view.main.a : p;
            follow(m.x, m.y);
        }
        onPositionChanged: m => { if (pressed) follow(m.x, m.y); }
        onReleased: { view.remember(); view.scrolled(); }
        Timer {
            interval: 40
            repeat: true
            running: mouse.pressed && (mouse.mouseY < 0 || mouse.mouseY > mouse.height)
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
