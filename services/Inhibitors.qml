pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/inhibitors.js" as I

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
    property int users: 0
    Timer { interval: 30000; repeat: true; running: root.users > 0 && !ShellState.locked; triggeredOnStart: true; onTriggered: root.refresh() }
    Process {
        id: proc
        command: ["sh", "-c", I.LIST_SH]
        stdout: StdioCollector { onStreamFinished: root.list = I.parse(text) }
    }
}
