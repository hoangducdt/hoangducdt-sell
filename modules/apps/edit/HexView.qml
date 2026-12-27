import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import "../../../lib/editor.js" as E
import "../../../lib/proc.js" as Proc

FocusScope {
    id: root

    required property string file
    property int top2: 0
    property var page: null
    readonly property font font: Qt.font({ family: Theme.monoFamily, pixelSize: Theme.fontSize.normal })
    readonly property real lineHeight: Math.ceil(metrics.height * 1.25)
    readonly property int rows: Math.max(1, Math.floor((height - 12) / lineHeight))
    readonly property int count: page ? Math.ceil(page.size / 16) : 0
    readonly property int size: page ? page.size : 0

    function go(row: int): void { top2 = Math.max(0, Math.min(Math.max(0, count - rows), row)); load(); }
    function load(): void {
        if (reader.running) { reader.again = true; return; }
        reader.row = top2;
        reader.command = Proc.run([Quickshell.shellPath("scripts/edit-io.sh"), "hex", file, String(top2), String(rows + 1)]);
        reader.running = true;
    }
    onFileChanged: { top2 = 0; load(); }
    onRowsChanged: load()
    Component.onCompleted: load()
    Keys.onPressed: e => {
        const step = { [Qt.Key_Down]: 1, [Qt.Key_Up]: -1, [Qt.Key_PageDown]: rows, [Qt.Key_PageUp]: -rows, [Qt.Key_Home]: -count, [Qt.Key_End]: count }[e.key];
        e.accepted = step !== undefined;
        if (step) go(top2 + step);
    }
    FontMetrics { id: metrics; font: root.font }
    TextMetrics { id: zeros; font: root.font; text: "0".repeat(48) }
    Process {
        id: reader
        property int row: 0
        property bool again: false
        stdout: StdioCollector { onStreamFinished: { const p = E.hexRows(text, reader.row); if (p) root.page = p; } }
        onExited: if (again) { again = false; root.load(); }
    }
    Rectangle { anchors.fill: parent; color: Theme.colors.m3surface }
    Column {
        x: 12; y: 6
        Repeater {
            model: root.page ? root.page.rows : []
            Row {
                id: row
                required property var modelData
                height: root.lineHeight
                spacing: 24
                Text { textFormat: Text.PlainText; text: row.modelData.at; font: root.font; color: Theme.colors.m3outline }
                Text { textFormat: Text.PlainText; width: zeros.advanceWidth; text: row.modelData.hex; font: root.font; color: Theme.colors.m3onSurface }
                Text { textFormat: Text.PlainText; text: row.modelData.text; font: root.font; color: Theme.colors.m3primary }
            }
        }
    }
    MouseArea { anchors.fill: parent; onPressed: root.forceActiveFocus() }
    WheelHandler { acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad; onWheel: e => root.go(root.top2 - Math.round((e.pixelDelta.y || e.angleDelta.y / 2) / 20)) }
    MouseArea {
        id: bar
        anchors { right: parent.right; top: parent.top; bottom: parent.bottom }
        width: 12
        visible: root.count > root.rows
        readonly property real knob: Math.max(28, height * root.rows / Math.max(1, root.count))
        function drag2(y: real): void { root.go(Math.round(Math.max(0, Math.min(1, (y - knob / 2) / Math.max(1, height - knob))) * (root.count - root.rows))); }
        onPressed: m => drag2(m.y)
        onPositionChanged: m => drag2(m.y)
        Rectangle { x: 3; width: 6; radius: 3; height: bar.knob; y: (bar.height - height) * root.top2 / Math.max(1, root.count - root.rows); color: Theme.colors.m3outline; opacity: 0.5 }
    }
}
