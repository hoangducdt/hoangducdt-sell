import QtQuick
import Quickshell.Io
import "../lib/proc.js" as P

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
