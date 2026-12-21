pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/sdfailed.js" as F
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var units: []
    readonly property string tip: F.tip(units, s => I18n.tr(s))

    function refresh(): void { reader.running = true; }
    function showLog(): void {
        refresh();
        const u = units[0];
        if (!u) return;
        Journal.showUnit(u.scope, u.unit);
        ShellState.openDashboard(5);
    }
    Component.onCompleted: refresh()
    Process {
        id: reader
        command: ["sh", "-c", F.CHECK_SH]
        stdout: StdioCollector {
            onStreamFinished: {
                const u = F.parse(text);
                if (JSON.stringify(u) !== JSON.stringify(root.units)) root.units = u;
            }
        }
    }
    Process {
        id: watcher
        running: true
        command: Proc.guarded(["sh", "-c", F.WATCH_SH])
        stdout: SplitParser { onRead: settle.restart() }
        onExited: retry.restart()
    }
    Timer { id: settle; interval: 1500; onTriggered: root.refresh() }
    Timer { id: retry; interval: 60000; onTriggered: watcher.running = true }
    Timer { interval: 60000; repeat: true; running: root.units.length > 0; onTriggered: root.refresh() }
}
