import QtQuick
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/editfind.js" as F
import "../../../lib/editor.js" as E
import "../../../lib/textbuf.js" as T
import "../../../lib/proc.js" as Proc

FocusScope {
    id: root

    property bool open: false
    property string folder: ""
    property string mode: "normal"
    property bool caseful: false
    property var results: []
    property string state2: ""
    property int at: -1
    property bool tabs: false
    property bool whole: false
    property bool busy: false
    required property var docs
    required property string io
    required property var nameOf
    required property var ask
    readonly property var how: ({ mode, caseful, whole })
    signal chosen(string path, int line, var query)
    signal inside(string key, int line, var query)
    signal said(string text)
    signal gone()

    function begin(where: string, picked: string): void {
        if (!folder) folder = where;
        if (picked && picked.indexOf("\n") < 0) words.text = picked;
        open = true;
        words.field.forceActiveFocus();
        words.field.selectAll();
    }
    function finish(): void { open = false; search.running = false; gone(); }
    function step(by: int): bool {
        if (!results.length) return false;
        at = at < 0 ? by > 0 ? 0 : results.length - 1 : (at + by + results.length) % results.length;
        hits.positionViewAtIndex(at, ListView.Contain);
        open2(at);
        return true;
    }
    function open2(i: int): void { at = i; const h = results[i]; if (h.key) inside(h.key, h.line, Object.assign({ text: words.text }, how)); else chosen(h.file, h.line, Object.assign({ text: words.text }, how)); }
    function open3(): var { return docs.filter(d => d.ready && !d.hex); }
    function start(): void {
        if (!words.text || busy) return;
        if (tabs) {
            search.running = false;
            const q = F.compile(words.text, how);
            at = -1;
            results = q.ok ? [].concat(...open3().map(d => F.lineRows(q, d.buf.lines, 1000).map(r => Object.assign({ key: d.key, file: d.file, name: nameOf(d) }, r)))) : [];
            state2 = q.ok ? results.length + " " + I18n.tr("dòng khớp") : I18n.tr("Mẫu tìm chưa đúng");
            return;
        }
        if (!folder) return;
        search.running = false;
        results = [];
        at = -1;
        state2 = I18n.tr("Đang tìm…");
        search.from = folder;
        search.command = Proc.run(["sh", "-c", "grep \"$@\" 2>/dev/null | head -n 5000", "sh"].concat(F.grepArgs(words.text, folder, Object.assign({ files: files.text }, how))));
        Qt.callLater(() => search.running = true);
    }

    function swap(): void {
        const q = F.compile(words.text, how);
        if (busy) return;
        if (!q.ok) { state2 = q.empty ? "" : I18n.tr("Mẫu tìm chưa đúng"); return; }
        if (tabs) { const n = inTabs(q, other.text, open3()); start(); done(n.files, n.places, 0); return; }
        if (!folder) return;
        busy = true;
        job.go(["sh", "-c", "grep \"$@\" 2>/dev/null; :", "sh"].concat(F.grepFiles(words.text, folder, Object.assign({ files: files.text }, how))), null, (code, out) => {
            const list = out.split("\0").filter(x => x);
            if (!list.length) { busy = false; state2 = "0 " + I18n.tr("dòng khớp"); return; }
            const text = other.text;
            ask(I18n.tr("Thay trong") + " " + list.length + " " + I18n.tr("tệp?"), [{ id: "yes", name: I18n.tr("Thay hết"), hint: I18n.tr("bản cũ giữ ở edit-backups") }, { id: "", name: I18n.tr("Không thay") }], c => {
                words.field.forceActiveFocus();
                if (c && c.id) each(q, text, list, 0, { files: 0, places: 0, bad: 0 }); else busy = false;
            });
        });
    }
    function inTabs(q: var, text: string, list: var): var {
        let files = 0, places = 0;
        for (const d of list) {
            if (d.locked || !d.ready || d.hex) continue;
            const edits = F.edits(q, d.buf.lines, text, null);
            if (!edits.length) continue;
            T.change(d.buf, [T.caret(0, 0)], edits, null, "");
            d.touched();
            files++;
            places += edits.length;
        }
        return { files, places };
    }
    function each(q: var, text: string, list: var, i: int, sum: var): void {
        if (i >= list.length) { busy = false; start(); done(sum.files, sum.places, sum.bad); return; }
        const path = list[i], next = () => each(q, text, list, i + 1, sum);
        state2 = I18n.tr("Đang thay…") + " " + (i + 1) + " / " + list.length;
        const mine = docs.find(d => d.file === path);
        if (mine) {
            const n = inTabs(q, text, [mine]);
            sum.files += n.files; sum.places += n.places;
            if (!n.files) sum.bad++;
            Qt.callLater(next);
            return;
        }
        job.go([io, "open", path], null, (code, out) => {
            const got = code ? null : E.parseOpen(out);
            if (!got || !got.writable) { sum.bad++; next(); return; }
            const buf = T.create(got.text), edits = F.edits(q, buf.lines, text, null);
            if (!edits.length) { next(); return; }
            T.change(buf, [T.caret(0, 0)], edits, null, "");
            job.go([io, "save", path, got.enc, got.bom ? "1" : "0", got.stamp, "must"], T.text(buf), code2 => { if (code2) sum.bad++; else { sum.files++; sum.places += edits.length; } next(); });
        });
    }
    function done(files: int, places: int, bad: int): void { said(I18n.tr("Đã thay") + " " + places + " · " + files + " " + I18n.tr("tệp") + (bad ? " · " + bad + " " + I18n.tr("tệp không sửa được") : "")); }

    visible: open
    implicitHeight: open ? 320 : 0
    Keys.onPressed: e => { if (e.key === Qt.Key_Escape) { finish(); e.accepted = true; } }
    EditJob { id: job }
    Process {
        id: search
        property string from: ""
        stdout: StdioCollector {
            onStreamFinished: {
                root.results = F.grepRows(text, search.from);
                root.state2 = root.results.length + (root.results.length >= 5000 ? "+" : "") + " " + I18n.tr("dòng khớp");
            }
        }
    }

    StyledRect { anchors.fill: parent; radius: 0; color: Theme.colors.m3surfaceContainer }
    Row {
        id: top2
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.small; leftMargin: Theme.padding.normal }
        spacing: Theme.spacing.small
        EditField { id: words; width: Math.max(140, root.width * 0.26); implicitHeight: 36; placeholder: I18n.tr("Tìm trong nhiều tệp"); field.onAccepted: root.start(); field.KeyNavigation.tab: other.field }
        EditField { id: files; width: Math.max(90, root.width * 0.13); implicitHeight: 36; icon: "filter_alt"; placeholder: "*.txt *.md"; field.onAccepted: root.start(); field.KeyNavigation.tab: words.field; visible: !root.tabs }
        Chip { visible: !root.tabs; icon: "folder"; maxWidth: root.width * 0.2; text: root.folder.split("/").pop() || "/"; tooltip: root.folder; onClicked: FilePicker.pick({ folder: true, title: I18n.tr("Thư mục cần tìm"), start: root.folder }, p => { if (p) root.folder = p; }) }
        Chip { text: ".*"; tooltip: I18n.tr("Biểu thức chính quy"); selected: root.mode === "regex"; onClicked: root.mode = root.mode === "regex" ? "normal" : "regex" }
        Chip { icon: "match_case"; tooltip: I18n.tr("Phân biệt hoa thường"); selected: root.caseful; onClicked: root.caseful = !root.caseful }
        Chip { text: I18n.tr("Cả từ"); selected: root.whole; onClicked: root.whole = !root.whole }
        IconButton { icon: "search"; tooltip: I18n.tr("Tìm"); onClicked: root.start() }
        IconButton { icon: "close"; tooltip: I18n.tr("Đóng"); onClicked: root.finish() }
    }
    Row {
        id: second
        anchors { left: parent.left; right: parent.right; top: top2.bottom; margins: Theme.padding.small; leftMargin: Theme.padding.normal }
        spacing: Theme.spacing.small
        EditField { id: other; width: words.width; implicitHeight: 36; icon: "find_replace"; placeholder: I18n.tr("Thay bằng"); field.onAccepted: root.swap(); field.KeyNavigation.tab: root.tabs ? words.field : files.field }
        Chip { text: I18n.tr("Thay hết"); enabled: !root.busy; onClicked: root.swap() }
        Chip { text: I18n.tr("Trong thư mục"); selected: !root.tabs; onClicked: root.tabs = false }
        Chip { text: I18n.tr("Trong các tab đang mở"); selected: root.tabs; onClicked: { root.tabs = true; root.start(); } }
    }
    StyledText { id: note; anchors { left: parent.left; leftMargin: Theme.padding.large; top: second.bottom; topMargin: 4 } text: root.state2; size: "small"; color: Theme.colors.m3onSurfaceVariant }
    ListView {
        id: hits
        anchors { left: parent.left; right: parent.right; top: note.bottom; bottom: parent.bottom; margins: Theme.padding.small }
        clip: true
        model: root.results
        boundsBehavior: Flickable.StopAtBounds
        delegate: Rectangle {
            id: hit
            required property var modelData
            required property int index
            width: ListView.view.width
            height: 26
            radius: 4
            color: index === root.at ? Qt.alpha(Theme.colors.m3primary, 0.22) : over.containsMouse ? Qt.alpha(Theme.colors.m3primary, 0.14) : "transparent"
            StyledText { id: where; x: Theme.padding.small; width: Math.min(implicitWidth, hit.width * 0.4); anchors.verticalCenter: parent.verticalCenter; text: hit.modelData.name + ":" + (hit.modelData.line + 1); size: "small"; elide: Text.ElideLeft; marquee: false; color: Theme.colors.m3primary }
            StyledText { anchors { left: where.right; leftMargin: Theme.spacing.normal; right: parent.right; verticalCenter: parent.verticalCenter } text: hit.modelData.text; size: "small"; font.family: Theme.monoFamily; elide: Text.ElideRight; marquee: false }
            MouseArea { id: over; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.open2(hit.index) }
        }
    }
}
