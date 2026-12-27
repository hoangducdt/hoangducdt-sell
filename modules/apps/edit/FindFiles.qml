import QtQuick
import Quickshell.Io
import qs.theme
import qs.services
import qs.components
import "../../../lib/editfind.js" as F
import "../../../lib/proc.js" as Proc

FocusScope {
    id: root

    property bool open: false
    property string folder: ""
    property string mode: "normal"
    property bool caseful: false
    property var results: []
    property string state2: ""
    signal chosen(string path, int line, var query)
    signal gone()

    function begin(where: string, picked: string): void {
        if (!folder) folder = where;
        if (picked && picked.indexOf("\n") < 0) words.text = picked;
        open = true;
        words.field.forceActiveFocus();
        words.field.selectAll();
    }
    function finish(): void { open = false; search.running = false; gone(); }
    function start(): void {
        if (!words.text || !folder) return;
        search.running = false;
        results = [];
        state2 = I18n.tr("Đang tìm…");
        search.from = folder;
        search.command = Proc.run(["sh", "-c", "grep \"$@\" 2>/dev/null | head -n 5000", "sh"].concat(F.grepArgs(words.text, folder, { mode, caseful, files: files.text })));
        Qt.callLater(() => search.running = true);
    }

    visible: open
    implicitHeight: open ? 280 : 0
    Keys.onPressed: e => { if (e.key === Qt.Key_Escape) { finish(); e.accepted = true; } }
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
        EditField { id: words; width: Math.max(140, root.width * 0.26); implicitHeight: 36; placeholder: I18n.tr("Tìm trong nhiều tệp"); field.onAccepted: root.start(); field.KeyNavigation.tab: files.field }
        EditField { id: files; width: Math.max(90, root.width * 0.13); implicitHeight: 36; icon: "filter_alt"; placeholder: "*.txt *.md"; field.onAccepted: root.start(); field.KeyNavigation.tab: words.field }
        Chip { icon: "folder"; maxWidth: root.width * 0.2; text: root.folder.split("/").pop() || "/"; tooltip: root.folder; onClicked: FilePicker.pick({ folder: true, title: I18n.tr("Thư mục cần tìm"), start: root.folder }, p => { if (p) root.folder = p; }) }
        Chip { text: ".*"; tooltip: I18n.tr("Biểu thức chính quy"); selected: root.mode === "regex"; onClicked: root.mode = root.mode === "regex" ? "normal" : "regex" }
        Chip { icon: "match_case"; tooltip: I18n.tr("Phân biệt hoa thường"); selected: root.caseful; onClicked: root.caseful = !root.caseful }
        IconButton { icon: "search"; tooltip: I18n.tr("Tìm"); onClicked: root.start() }
        IconButton { icon: "close"; tooltip: I18n.tr("Đóng"); onClicked: root.finish() }
    }
    StyledText { id: note; anchors { left: parent.left; leftMargin: Theme.padding.large; top: top2.bottom; topMargin: 4 } text: root.state2; size: "small"; color: Theme.colors.m3onSurfaceVariant }
    ListView {
        anchors { left: parent.left; right: parent.right; top: note.bottom; bottom: parent.bottom; margins: Theme.padding.small }
        clip: true
        model: root.results
        boundsBehavior: Flickable.StopAtBounds
        delegate: Rectangle {
            id: hit
            required property var modelData
            width: ListView.view.width
            height: 26
            radius: 4
            color: over.containsMouse ? Qt.alpha(Theme.colors.m3primary, 0.14) : "transparent"
            StyledText { id: where; x: Theme.padding.small; width: Math.min(implicitWidth, hit.width * 0.4); anchors.verticalCenter: parent.verticalCenter; text: hit.modelData.name + ":" + (hit.modelData.line + 1); size: "small"; elide: Text.ElideLeft; marquee: false; color: Theme.colors.m3primary }
            StyledText { anchors { left: where.right; leftMargin: Theme.spacing.normal; right: parent.right; verticalCenter: parent.verticalCenter } text: hit.modelData.text; size: "small"; font.family: Theme.monoFamily; elide: Text.ElideRight; marquee: false }
            MouseArea { id: over; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.chosen(hit.modelData.file, hit.modelData.line, { text: words.text, mode: root.mode, caseful: root.caseful }) }
        }
    }
}
