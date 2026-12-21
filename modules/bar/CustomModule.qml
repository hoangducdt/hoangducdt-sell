import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.components
import qs.services
import "../../lib/custommods.js" as CM
import "../../lib/proc.js" as Proc
import "../../lib/sparkline.js" as G

BarChip {
    id: chip
    property string modId: ""
    readonly property var mod: CM.normalize(Config.get("customModules", [])).find(m => m.id === chip.modId) ?? null
    property bool skipped: false
    readonly property bool shown: !CM.hidden(mod, res, skipped)
    visible: shown
    icon: res.icon || (mod?.icon ?? "terminal")
    text: (mod?.label ? mod.label + (out ? " " : "") : "") + out
    active: res.urgent
    property var res: CM.parseOutput("", 60)
    property var shownText: null
    function show(r: var): void {
        chip.skipped = false;
        const spec = CM.updateSpec(chip.mod, chip.shownText, r);
        chip.shownText = r.text;
        chip.res = r;
        if (spec) Quickshell.execDetached(spec);
    }
    readonly property string out: res.text
    property var hist: []
    onResChanged: if (mod && mod.graph !== "off") hist = G.pushSample(hist, res.percentage, 20)
    trailing: mod && mod.graph !== "off" && res.percentage >= 0 ? graphC : null
    Component {
        id: graphC
        Item {
            implicitWidth: chip.mod?.graph === "gauge" ? chip.barS.iconSize + 2 : 30
            implicitHeight: Math.max(8, chip.barS.iconSize - 2)
            readonly property color tint: chip.active ? chip.foreground : Theme.colors.m3primary
            CircularProgress {
                visible: chip.mod?.graph === "gauge"
                anchors.fill: parent
                thickness: 2.5
                animated: false
                value: Math.max(0, chip.res.percentage) / 100
                color: parent.tint
            }
            Sparkline {
                anchors.fill: parent
                kind: chip.mod?.graph ?? "line"
                series: chip.mod?.graph === "line" || chip.mod?.graph === "bar" ? chip.hist : []
                color: parent.tint
            }
        }
    }

    function refresh(): void {
        if (!mod || mod.stream) return;
        if (runner.running) return;
        runner.command = Proc.guarded(CM.runArgv(mod.command, 10, mod.runIf));
        runner.running = true;
    }
    onClicked: {
        if (!mod) return;
        if (mod.click) Quickshell.execDetached(["sh", "-c", mod.click]);
        refresh();
    }
    readonly property string key: mod ? JSON.stringify([mod.command, mod.interval, mod.stream, mod.runIf]) : ""
    onKeyChanged: {
        hist = [];
        res = CM.parseOutput("", 60);
        shownText = null;
        skipped = false;
        if (streamer.running) { restartNow = true; streamer.signal(15); }
        else if (mod?.stream) Qt.callLater(() => { if (chip.mod?.stream && !streamer.running) streamer.running = true; });
        if (mod && !mod.stream) Qt.callLater(refresh);
    }

    Process {
        id: runner
        stdout: StdioCollector { onStreamFinished: if (CM.isSkip(text)) chip.skip(); else chip.show(CM.parseOutput(text, 60)) }
    }
    function skip(): void {
        skipped = true;
        res = CM.parseOutput("", 60);
        shownText = null;
        hist = [];
    }
    property bool restartNow: false
    Connections {
        target: ShellState
        function onCustomRefresh(id: string, sig: int): void {
            if (!CM.matches(chip.mod, id, sig)) return;
            if (!chip.mod.stream) { chip.refresh(); return; }
            streamRetry.stop();
            if (streamer.running) { chip.restartNow = true; streamer.signal(15); }
            else streamer.running = true;
        }
    }
    Timer {
        running: !!chip.mod && !chip.mod.stream && chip.mod.interval > 0
        interval: (chip.mod?.interval ?? 60) * 1000
        repeat: true
        onTriggered: chip.refresh()
    }
    Process {
        id: streamer
        command: chip.mod ? Proc.guarded(CM.runArgv(chip.mod.command, 0, chip.mod.runIf)) : []
        stdout: SplitParser { onRead: line => { if (CM.isSkip(line)) { chip.skip(); return; } const r = CM.parseOutput(line, 60); if (r.text || r.icon || r.percentage >= 0) chip.show(r); } }
        onExited: {
            const now = chip.restartNow;
            chip.restartNow = false;
            if (!chip.mod?.stream) return;
            if (now) { Qt.callLater(() => { if (chip.mod?.stream && !streamer.running) streamer.running = true; }); return; }
            const ms = CM.restartDelay(chip.mod);
            if (ms > 0) { streamRetry.interval = ms; streamRetry.restart(); }
        }
    }
    Timer { id: streamRetry; interval: 10000; onTriggered: if (chip.mod?.stream && !streamer.running) streamer.running = true }

    Rectangle {
        visible: chip.res.percentage >= 0 && (chip.mod?.graph ?? "off") === "off"
        anchors.left: parent.left; anchors.bottom: parent.bottom
        anchors.leftMargin: chip.radius / 2; anchors.bottomMargin: 2
        height: 2; radius: 1
        width: Math.max(0, (parent.width - chip.radius) * chip.res.percentage / 100)
        color: chip.active ? chip.foreground : Theme.colors.m3primary
    }
    HoverHandler { id: hover }
    BarInfo { target: chip; hovered: hover.hovered && chip.res.tooltip !== ""; text: chip.res.tooltip }
}
