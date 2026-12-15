pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/inhibitors.js" as I

// 6.16: apps keeping the machine awake (logind "block" inhibitors on sleep / idle / shutdown) — a bar
// chip while there are any, the list in the system panel with "End" for the user's own processes.
// Read every 30 s and when the system panel opens (busctl, lib/inhibitors.js).
Singleton {
    id: root

    property var list: []
    function refresh(): void { if (!proc.running) proc.running = true; }
    function end(x: var): void {
        const argv = I.endArgv(x);
        if (!argv) return;
        Quickshell.execDetached(argv);
        again.restart();
    }
    Timer { id: again; interval: 1500; onTriggered: root.refresh() }
    Timer { interval: 30000; repeat: true; running: true; triggeredOnStart: true; onTriggered: root.refresh() }
    Process {
        id: proc
        command: ["sh", "-c", I.LIST_SH]
        stdout: StdioCollector { onStreamFinished: root.list = I.parse(text) }
    }
}
