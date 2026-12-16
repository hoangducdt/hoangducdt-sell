import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.components
import "../../lib/custommods.js" as CM
import "../../lib/proc.js" as Proc
import "../../lib/sparkline.js" as G

// A custom bar module (5.43, Settings → Bar → Custom modules): an icon + the first line its command
// prints — or, a JSON object (6.31, lib/custommods.js parseOutput): text, tooltip, alt (icon), class
// (warning / critical → highlighted), percentage (a bar under the chip). Runs at start and after a
// click; every `interval` s only when one is set (≥ 5 s); a stream command keeps running and each new line is the text. One run at a time, ended after 10 s.
BarChip {
    id: chip
    property string modId: ""
    readonly property var mod: CM.normalize(Config.get("customModules", [])).find(m => m.id === chip.modId) ?? null
    readonly property bool shown: mod !== null
    visible: shown
    icon: res.icon || (mod?.icon ?? "terminal")
    text: (mod?.label ? mod.label + (out ? " " : "") : "") + out
    active: res.urgent
    property var res: CM.parseOutput("", 60)
    // 6.57.1: a new output → mod.onUpdate when the text changed (null: nothing shown yet)
    property var shownText: null
    function show(r: var): void {
        const spec = CM.updateSpec(chip.mod, chip.shownText, r);
        chip.shownText = r.text;
        chip.res = r;
        if (spec) Quickshell.execDetached(spec);
    }
    readonly property string out: res.text
    // 6.43.1: the last percentages printed, for the graph (mod.graph)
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
        if (runner.running) return;          // never two at once
        runner.command = Proc.guarded(CM.runArgv(mod.command, 10));
        runner.running = true;
    }
    onClicked: {
        if (!mod) return;
        if (mod.click) Quickshell.execDetached(["sh", "-c", mod.click]);
        refresh();
    }
    // a changed command / interval / mode: run again with it
    readonly property string key: mod ? JSON.stringify([mod.command, mod.interval, mod.stream]) : ""
    onKeyChanged: {
        hist = [];
        res = CM.parseOutput("", 60);
        shownText = null;
        if (streamer.running) streamer.signal(15);          // (its exit starts the new one 10 s later)
        else if (mod?.stream) Qt.callLater(() => { if (chip.mod?.stream && !streamer.running) streamer.running = true; });
        if (mod && !mod.stream) Qt.callLater(refresh);
    }

    Process {
        id: runner
        stdout: StdioCollector { onStreamFinished: chip.show(CM.parseOutput(text, 60)) }
    }
    Timer {
        running: !!chip.mod && !chip.mod.stream && chip.mod.interval > 0
        interval: (chip.mod?.interval ?? 60) * 1000
        repeat: true
        onTriggered: chip.refresh()
    }
    // stream: each line printed is the new text; the command ended → started again 10 s later
    Process {
        id: streamer
        command: chip.mod ? Proc.guarded(CM.runArgv(chip.mod.command, 0)) : []
        stdout: SplitParser { onRead: line => { const r = CM.parseOutput(line, 60); if (r.text || r.icon || r.percentage >= 0) chip.show(r); } }
        onExited: if (chip.mod?.stream) streamRetry.restart()
    }
    Timer { id: streamRetry; interval: 10000; onTriggered: if (chip.mod?.stream && !streamer.running) streamer.running = true }

    // 6.31: percentage → a thin bar along the bottom; tooltip from the JSON
    Rectangle {
        visible: chip.res.percentage >= 0 && (chip.mod?.graph ?? "off") === "off"
        anchors.left: parent.left; anchors.bottom: parent.bottom
        anchors.leftMargin: chip.radius / 2; anchors.bottomMargin: 2
        height: 2; radius: 1
        width: Math.max(0, (parent.width - chip.radius) * chip.res.percentage / 100)
        color: chip.active ? chip.foreground : Theme.colors.m3primary
    }
    HoverHandler { id: hover }
    Tooltip { target: chip; hovered: hover.hovered && chip.res.tooltip !== ""; text: chip.res.tooltip }
}
