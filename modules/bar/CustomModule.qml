import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.components
import "../../lib/custommods.js" as CM
import "../../lib/proc.js" as Proc

// A custom bar module (5.43, Settings → Bar → Custom modules): an icon + the first line its command
// prints. Runs at start and after a click; every `interval` s only when one is set (≥ 5 s); a stream
// command keeps running and each new line is the text. One run at a time, ended after 10 s.
BarChip {
    id: chip
    property string modId: ""
    readonly property var mod: CM.normalize(Config.get("customModules", [])).find(m => m.id === chip.modId) ?? null
    readonly property bool shown: mod !== null
    visible: shown
    icon: mod?.icon ?? "terminal"
    text: (mod?.label ? mod.label + (out ? " " : "") : "") + out
    property string out: ""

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
        out = "";
        if (streamer.running) streamer.signal(15);          // (its exit starts the new one 10 s later)
        else if (mod?.stream) Qt.callLater(() => { if (chip.mod?.stream && !streamer.running) streamer.running = true; });
        if (mod && !mod.stream) Qt.callLater(refresh);
    }

    Process {
        id: runner
        stdout: StdioCollector { onStreamFinished: chip.out = CM.outputText(text, 60) }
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
        stdout: SplitParser { onRead: line => { const t = CM.outputText(line, 60); if (t) chip.out = t; } }
        onExited: if (chip.mod?.stream) streamRetry.restart()
    }
    Timer { id: streamRetry; interval: 10000; onTriggered: if (chip.mod?.stream && !streamer.running) streamer.running = true }
}
