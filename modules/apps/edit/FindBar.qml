import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/textbuf.js" as T
import "../../../lib/editfind.js" as F

FocusScope {
    id: root

    required property var view
    property bool open: false
    property bool replacing: false
    property string mode: "normal"
    property bool caseful: false
    property bool whole: false
    property bool inside: false
    property var range: null
    property string count: ""
    readonly property var options: ({ mode, caseful, whole })
    readonly property var query: F.compile(find.text, options)
    signal played(string id, var arg)
    signal said(string text)

    function begin(replace: bool): void {
        const v = view, picked = v ? v.chosen() : "";
        replacing = replace;
        inside = !!v && picked.indexOf("\n") >= 0;
        range = inside ? { a: T.from(v.main), b: T.to(v.main) } : null;
        if (picked && !inside) { find.text = picked; if (mode !== "normal") mode = "normal"; }
        open = true;
        find.field.forceActiveFocus();
        find.field.selectAll();
        counter.restart();
    }
    function finish(): void { open = false; if (view) view.forceActiveFocus(); }
    function go(back: bool): void {
        if (!query.ok || !view) return;
        if (!view.act("seek:", [find.text, options, back])) said(I18n.tr("Không tìm thấy"));
    }
    function one(): void {
        const v = view;
        if (!v || !query.ok) return;
        const r = F.next(query, v.doc.buf.lines, T.from(v.main), false);
        if (r && r.a.l === T.from(v.main).l && r.a.c === T.from(v.main).c && r.b.l === T.to(v.main).l && r.b.c === T.to(v.main).c) v.act("insert:", F.filled(query, other.text, r.m));
        go(false);
        counter.restart();
    }
    function every(): void {
        const v = view;
        if (!v || !query.ok) return;
        if (v.doc.locked) { said(I18n.tr("Tab này đang khoá, không sửa được")); return; }
        const list = F.edits(query, v.doc.buf.lines, other.text, inside ? range : null);
        if (list.length) { v.put(T.change(v.doc.buf, v.carets, list, () => [T.caret(v.main.h.l, v.main.h.c)], ""), true); range = null; inside = false; }
        said(I18n.tr("Đã thay") + " " + list.length);
        counter.restart();
    }
    function matches(): var { return view && query.ok ? F.all(query, view.doc.buf.lines, { limit: 100000, range: inside ? range : null }) : []; }
    function selectAll(): void {
        const list = matches();
        if (list.length > 5000) { said(I18n.tr("Quá nhiều chỗ khớp để chọn hết")); return; }
        if (list.length) { view.put(T.clamp(view.doc.buf, list.map(r => ({ a: r.a, h: r.b, x: -1 }))), false); finish(); }
    }
    function tintAll(): void {
        const list = matches(), b = view.doc.buf;
        T.untint(b, 6);
        T.tint(b, list, 6);
        view.doc.fresh();
        said(I18n.tr("Đã tô màu") + " " + list.length);
    }
    function markAll(): void {
        const list = matches(), b = view.doc.buf;
        b.marks = b.marks.concat(list.map(r => r.a.l)).filter((l, i, all) => all.indexOf(l) === i || all.length > 20000).sort((p, q) => p - q);
        view.doc.fresh();
        said(I18n.tr("Đã đánh dấu") + " " + list.length);
    }

    visible: open
    implicitHeight: open ? rows.implicitHeight + Theme.padding.small * 2 : 0
    onQueryChanged: counter.restart()
    onInsideChanged: counter.restart()
    Keys.onPressed: e => {
        if (e.key === Qt.Key_Escape) { finish(); e.accepted = true; }
        else if (e.key === Qt.Key_F3) { go(!!(e.modifiers & Qt.ShiftModifier)); e.accepted = true; }
    }
    Timer {
        id: counter
        interval: 200
        onTriggered: {
            if (!root.open) return;
            if (!root.query.ok) { root.count = root.query.empty ? "" : I18n.tr("Mẫu tìm chưa đúng"); return; }
            const n = root.matches().length;
            root.count = (n >= 100000 ? "100000+" : n) + " " + I18n.tr("chỗ khớp");
        }
    }

    StyledRect { anchors.fill: parent; radius: 0; color: Theme.colors.m3surfaceContainer }
    Column {
        id: rows
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.small; leftMargin: Theme.padding.normal }
        spacing: Theme.spacing.small
        Row {
            width: parent.width
            spacing: Theme.spacing.small
            EditField {
                id: find
                width: Math.max(160, Math.min(420, rows.width - 260))
                implicitHeight: 36
                placeholder: I18n.tr("Tìm")
                field.onAccepted: root.go(false)
                field.KeyNavigation.tab: root.replacing ? other.field : null
            }
            IconButton { icon: "keyboard_arrow_up"; tooltip: I18n.tr("Chỗ khớp trước"); onClicked: root.go(true) }
            IconButton { icon: "keyboard_arrow_down"; tooltip: I18n.tr("Chỗ khớp sau"); onClicked: root.go(false) }
            StyledText { anchors.verticalCenter: parent.verticalCenter; width: 110; text: root.count; size: "small"; elide: Text.ElideRight; color: !root.query.ok && !root.query.empty ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant }
            IconButton { icon: "close"; tooltip: I18n.tr("Đóng"); onClicked: root.finish() }
        }
        Row {
            visible: root.replacing
            spacing: Theme.spacing.small
            EditField { id: other; width: find.width; implicitHeight: 36; placeholder: I18n.tr("Thay bằng"); icon: "edit"; field.onAccepted: root.one(); field.KeyNavigation.backtab: find.field }
            Chip { text: I18n.tr("Thay"); onClicked: root.one() }
            Chip { text: I18n.tr("Thay hết"); onClicked: root.every() }
        }
        Flow {
            width: parent.width
            spacing: Theme.spacing.small
            Chip { text: I18n.tr("Thường"); selected: root.mode === "normal"; onClicked: root.mode = "normal" }
            Chip { text: "\\n \\t"; tooltip: I18n.tr("Mở rộng: xuống dòng, tab, mã ký tự"); selected: root.mode === "extended"; onClicked: root.mode = "extended" }
            Chip { text: ".*"; tooltip: I18n.tr("Biểu thức chính quy"); selected: root.mode === "regex"; onClicked: root.mode = "regex" }
            Chip { icon: "match_case"; tooltip: I18n.tr("Phân biệt hoa thường"); selected: root.caseful; onClicked: root.caseful = !root.caseful }
            Chip { text: I18n.tr("Cả từ"); selected: root.whole; onClicked: root.whole = !root.whole }
            Chip { visible: !!root.range; text: I18n.tr("Trong vùng chọn"); selected: root.inside; onClicked: root.inside = !root.inside }
            Chip { text: I18n.tr("Chọn mọi chỗ"); onClicked: root.selectAll() }
            Chip { text: I18n.tr("Đánh dấu các dòng"); onClicked: root.markAll() }
            Chip { text: I18n.tr("Tô màu mọi chỗ"); onClicked: root.tintAll() }
        }
    }
}
