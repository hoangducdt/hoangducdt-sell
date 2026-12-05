import QtQuick
import Quickshell.Io
import "../lib/proc.js" as P

// A Process for refreshes: rerun() asked while it still runs makes it run once more right after
// (plain `running = true` would be dropped — audit 3 R1#5).
Process {
    id: proc
    property bool again: false
    function rerun(): void {
        const r = P.ask(running, again);
        again = r.again;
        if (r.start) running = true;
    }
    onRunningChanged: if (!running) {
        const r = P.ended(again);
        again = r.again;
        if (r.start) running = true;
    }
}
