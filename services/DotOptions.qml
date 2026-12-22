pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    property var queue: []
    function set(pairs: var): void { queue = queue.concat([pairs]); _next(); }
    function _next(): void {
        if (writer.running || !queue.length) return;
        writer.command = ["bash", Quickshell.shellDir + "/scripts/dot-options.sh", "set"].concat(queue[0]);
        queue = queue.slice(1);
        writer.running = true;
    }
    Process {
        id: writer
        stderr: StdioCollector { id: err }
        onExited: code => { if (code !== 0) console.warn("[sell] installer options not saved:", code, err.text.trim()); }
        onRunningChanged: if (!running) Qt.callLater(root._next)
    }
}
