import QtQuick
import Quickshell
import qs.theme
import "../../../lib/textbuf.js" as T

FocusScope {
    id: view

    required property var doc
    property int side: 0
    property var carets: [T.caret(0, 0)]
    property real topLine: 0
    property int leftCell: 0
    readonly property bool active: sink.activeFocus
    readonly property var main: T.main(carets)
    readonly property int count: doc.live.buf.lines.length
    readonly property font font: Qt.font({ family: Theme.monoFamily, pixelSize: Theme.fontSize.normal })
    readonly property real cell: Math.max(1, metrics.advanceWidth("0"))
    readonly property real lineHeight: Math.ceil(metrics.height * 1.25)
    readonly property int pad: 6
    readonly property real gutter: Math.ceil(cell * Math.max(3, String(count).length)) + 24
    readonly property int rows: Math.max(1, Math.floor(height / lineHeight))
    readonly property int cells: Math.max(1, Math.floor((width - gutter - pad * 2) / cell))
    readonly property int first: Math.floor(topLine)
    readonly property real shift: topLine - first
    readonly property real last: Math.max(0, count - rows)
    property bool blink: true
    signal wanted(string key)

    clip: true

    function take(): void {
        const v = doc.views[side];
        carets = T.clamp(doc.buf, v.carets);
        topLine = Math.min(v.top, last);
        leftCell = 0;
    }
    function remember(): void {
        const v = doc.views.slice();
        v[side] = { carets, top: topLine };
        doc.views = v;
    }
    function put(next: var, edited: bool): void {
        if (!next) return;
        carets = next;
        blink = true;
        blinker.restart();
        if (edited) doc.touched();
        show();
        remember();
    }
    function show(): void {
        const h = main.h, x = T.seen(doc.buf.lines[h.l], h.c);
        if (h.l < topLine) topLine = h.l;
        else if (h.l > topLine + rows - 1) topLine = Math.max(0, h.l - rows + 1);
        if (x < leftCell) leftCell = Math.max(0, x - 8);
        else if (x > leftCell + cells - 1) leftCell = x - cells + 9;
    }
    function scroll(lines: real): void { topLine = Math.max(0, Math.min(last, topLine + lines)); remember(); }
    function mark(l: int): void { T.toggleMark(doc.buf, l); doc.rev++; doc.kepting(); }
    function goMark(delta: int): void {
        const l = T.nextMark(doc.buf, main.h.l, delta);
        if (l >= 0) put([T.caret(l, 0)], false);
    }
    function paste(): void { const t = Quickshell.clipboardText; if (t && doc.ready) put(T.insert(doc.buf, carets, t), true); }
    function copy(): void { const t = T.copied(doc.buf, carets); if (t) Quickshell.clipboardText = t; }
    function cut(): void { copy(); put(T.cut(doc.buf, carets), true); }
    function undo(): void { put(T.undo(doc.buf), true); }
    function redo(): void { put(T.redo(doc.buf), true); }
    function spot(x: real, y: real): var {
        const l = Math.max(0, Math.min(count - 1, Math.floor(topLine + y / lineHeight)));
        const cellAt = Math.max(0, (x - gutter - pad) / cell + leftCell);
        const line = doc.buf.lines[l], c = T.unseen(line, cellAt);
        return { l, c, over: Math.max(0, Math.round(cellAt) - T.seen(line, line.length)) };
    }

    Component.onCompleted: take()
    onDocChanged: take()
    onCaretsChanged: sink.follow()
    Connections {
        target: view.doc
        function onRevChanged(): void { view.carets = T.clamp(view.doc.buf, view.carets); view.topLine = Math.min(view.topLine, view.last); }
        function onReadyChanged(): void { view.take(); }
    }

    FontMetrics { id: metrics; font: view.font }
    Timer { id: blinker; interval: 530; repeat: true; running: view.active && !Theme.calm; onTriggered: view.blink = !view.blink; onRunningChanged: view.blink = true }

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
            model: view.carets.length
            Rectangle {
                required property int index
                readonly property var at: (view.carets[index] ?? view.main).h
                visible: view.active && view.blink && sink.preeditText === ""
                x: Math.round((T.seen(view.doc.live.buf.lines[at.l] ?? "", at.c) - view.leftCell) * view.cell) + view.pad - 1
                y: (at.l - view.topLine) * view.lineHeight + 1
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
            x: Math.round((T.seen(view.doc.live.buf.lines[view.main.h.l] ?? "", view.main.h.c) - view.leftCell - sink.beforeCells) * view.cell) + view.pad
            y: (view.main.h.l - view.topLine) * view.lineHeight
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
                if (view.doc.ready) view.put(T.retype(view.doc.buf, view.carets, was, now), true);
                follow();
            }
            onTextChanged: drain()
            onPreeditTextChanged: if (preeditText === "") Qt.callLater(follow)
            Keys.priority: Keys.BeforeItem
            Keys.onPressed: e => keys.press(e)
        }
    }

    QtObject {
        id: keys
        readonly property var plain: ({ [Qt.Key_Left]: "left", [Qt.Key_Right]: "right", [Qt.Key_Up]: "up", [Qt.Key_Down]: "down", [Qt.Key_Home]: "home", [Qt.Key_End]: "end", [Qt.Key_PageUp]: "pageUp", [Qt.Key_PageDown]: "pageDown" })
        readonly property var strong: ({ [Qt.Key_Left]: "wordLeft", [Qt.Key_Right]: "wordRight", [Qt.Key_Home]: "top", [Qt.Key_End]: "bottom" })
        function press(e: var): void {
            const ctrl = !!(e.modifiers & Qt.ControlModifier), shift = !!(e.modifiers & Qt.ShiftModifier), alt = !!(e.modifiers & Qt.AltModifier), k = e.key, d = view.doc;
            e.accepted = true;
            if (!d.ready) { e.accepted = false; return; }
            if (alt && !ctrl && (k === Qt.Key_Up || k === Qt.Key_Down)) {
                if (shift) view.put(T.addRow(d.buf, view.carets, k === Qt.Key_Up ? -1 : 1), false);
                else view.put(T.moveRows(d.buf, view.carets, k === Qt.Key_Up ? -1 : 1), true);
            }
            else if (ctrl && (k === Qt.Key_Up || k === Qt.Key_Down)) view.scroll(k === Qt.Key_Up ? -1 : 1);
            else if (!alt && (ctrl ? strong : plain)[k]) view.put(T.move(d.buf, view.carets, (ctrl ? strong : plain)[k], shift, Math.max(1, view.rows - 1)), false);
            else if (k === Qt.Key_Return || k === Qt.Key_Enter) view.put(T.newline(d.buf, view.carets), true);
            else if (k === Qt.Key_Backspace) view.put(T.erase(d.buf, view.carets, ctrl ? "wordLeft" : "left"), true);
            else if (k === Qt.Key_Delete && !shift) view.put(T.erase(d.buf, view.carets, ctrl ? "wordRight" : "right"), true);
            else if (k === Qt.Key_Tab && !ctrl) view.put(T.indent(d.buf, view.carets), true);
            else if (k === Qt.Key_Backtab && !ctrl) view.put(T.outdent(d.buf, view.carets), true);
            else if (k === Qt.Key_Escape && (view.carets.length > 1 || !T.empty(view.main))) view.put([T.caret(view.main.h.l, view.main.h.c)], false);
            else if (ctrl && k === Qt.Key_A) { view.carets = T.all(d.buf); view.remember(); }
            else if (ctrl && k === Qt.Key_C) view.copy();
            else if (ctrl && k === Qt.Key_X) view.cut();
            else if (ctrl && k === Qt.Key_V) view.paste();
            else if (ctrl && !shift && k === Qt.Key_Z) view.undo();
            else if (ctrl && (k === Qt.Key_Y || k === Qt.Key_Z)) view.redo();
            else if (ctrl && k === Qt.Key_D) view.put(T.duplicate(d.buf, view.carets), true);
            else if (ctrl && k === Qt.Key_F2) view.mark(view.main.h.l);
            else if (k === Qt.Key_F2) view.goMark(shift ? -1 : 1);
            else e.accepted = false;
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
        width: view.width - x - bar.width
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
        onReleased: view.put(view.carets, false)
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
            if (e.modifiers & Qt.ShiftModifier || Math.abs(dx) > Math.abs(dy)) view.leftCell = Math.max(0, view.leftCell - Math.round(dx || dy));
            else view.scroll(-dy);
        }
    }
    MouseArea {
        id: bar
        anchors { right: parent.right; top: parent.top; bottom: parent.bottom }
        width: 12
        visible: view.last > 0
        preventStealing: true
        readonly property real knobHeight: Math.max(28, height * view.rows / Math.max(1, view.count))
        function go(y: real): void { view.topLine = Math.max(0, Math.min(view.last, (y - knobHeight / 2) / Math.max(1, height - knobHeight) * view.last)); view.remember(); }
        onPressed: m => go(m.y)
        onPositionChanged: m => go(m.y)
        Rectangle {
            x: 3
            y: (bar.height - height) * (view.last > 0 ? view.topLine / view.last : 0)
            width: 6; height: bar.knobHeight; radius: 3
            color: Theme.colors.m3outline
            opacity: bar.pressed ? 0.9 : 0.5
        }
    }
}
