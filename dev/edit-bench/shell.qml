//@ pragma UseQApplication
import QtQuick
import Quickshell
import Quickshell.Io

FloatingWindow {
    id: win
    implicitWidth: 1200
    implicitHeight: 800
    readonly property string file: Quickshell.env("EDIT_BENCH_FILE")
    readonly property bool box: kind !== "lines"
    readonly property bool fixed: kind === "textedit-fixed"
    readonly property string kind: Quickshell.env("EDIT_BENCH_KIND")
    property real began: Date.now()
    property var out: ({})
    property int frames: 0
    property real worst: 0
    property real last: 0
    property bool scrolling: false
    property int rows: 0
    property int before: 0

    function note(name: string, from: real): void { out[name] = Date.now() - from; }
    function memory(): void { status.running = true; }

    FileView { id: source; path: win.file; blockAllReads: true }
    Process {
        id: status
        command: ["sh", "-c", 'grep -h "VmRSS\\|VmHWM" "/proc/$PPID/status"']
        stdout: StdioCollector {
            onStreamFinished: {
                const n = text.match(/\d+/g).map(Number);
                win.out.peakMiB = Math.round(n[0] / 1024);
                win.out.rssMiB = Math.round(n[1] / 1024);
                console.log("RESULT " + JSON.stringify(win.out));
                Qt.quit();
            }
        }
    }

    Flickable {
        id: flick
        anchors.fill: parent
        visible: win.box
        contentWidth: edit.width
        contentHeight: edit.height
        TextEdit { id: edit; width: win.fixed ? 2000 : implicitWidth; height: win.fixed ? win.rows * 17 : implicitHeight; font.family: "monospace"; font.pixelSize: 14; textFormat: TextEdit.PlainText; wrapMode: TextEdit.NoWrap }
    }
    ListView {
        id: list
        property var lines: []
        anchors.fill: parent
        visible: win.kind === "lines"
        model: lines.length
        reuseItems: true
        cacheBuffer: 200
        delegate: Text {
            required property int index
            height: 18
            font.family: "monospace"
            font.pixelSize: 14
            textFormat: Text.PlainText
            text: list.lines[index] ?? ""
        }
    }

    Timer {
        interval: 700
        running: true
        onTriggered: {
            win.began = Date.now();
            const text = source.text();
            win.note("read", win.began);
            win.rows = text.split("\n").length;
            const t = Date.now();
            if (win.box) edit.text = text;
            else list.lines = text.split("\n");
            win.note("show", t);
            Qt.callLater(() => { win.note("ready", win.began); typing.start(); });
        }
    }
    Timer {
        id: typing
        interval: 300
        onTriggered: {
            win.before = edit.length;
            const at = Date.now();
            if (win.box) {
                const middle = Math.floor(edit.length / 2);
                for (let i = 0; i < 20; i++) edit.insert(middle + i, "x");
            } else {
                const middle = list.lines.length >> 1;
                for (let i = 0; i < 20; i++) list.lines[middle] = list.lines[middle].slice(0, i) + "x" + list.lines[middle].slice(i);
            }
            if (win.box) win.out.typed = edit.length - win.before;
            win.out.keyMs = (Date.now() - at) / 20;
            win.last = Date.now();
            win.scrolling = true;
        }
    }
    Timer {
        id: scroll
        interval: 1
        repeat: true
        running: win.scrolling
        onTriggered: {
            const now = Date.now();
            if (win.frames) win.worst = Math.max(win.worst, now - win.last);
            win.last = now;
            const view = win.box ? flick : list;
            view.contentY = (view.contentHeight - view.height) * ((win.frames * 37) % 100) / 100;
            if (++win.frames < 100) return;
            stop();
            win.out.scrollWorstMs = win.worst;
            win.memory();
        }
    }
}
