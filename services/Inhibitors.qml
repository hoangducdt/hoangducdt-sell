pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/inhibitors.js" as I

// 6.16: apps keeping the machine awake (logind "block" inhibitors on sleep / idle / shutdown) — a bar
// chip while there are any, the list in the system panel with "End" for the user's own processes.
// Read every 30 s while a bar chip is there, and when the system panel opens (busctl, lib/inhibitors.js).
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
    // (polled only while a bar shows the chip — I3: no timer ticking for nothing — and not while locked)
    property int users: 0
    Timer { interval: 30000; repeat: true; running: root.users > 0 && !ShellState.locked; triggeredOnStart: true; onTriggered: root.refresh() }
    Process {
        id: proc
        command: ["sh", "-c", I.LIST_SH]
        stdout: StdioCollector { onStreamFinished: root.list = I.parse(text) }
    }
}
