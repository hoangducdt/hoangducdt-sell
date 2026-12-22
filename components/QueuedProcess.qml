import Quickshell.Io

Process {
    property var queued: null
    property bool ended: false
    onRunningChanged: if (running) ended = false; else if (!ended) queued = null
    function ask(args: var): void {
        if (running) { queued = args; return; }
        command = args;
        running = true;
    }
    onExited: {
        ended = true;
        if (!queued) return;
        command = queued;
        queued = null;
        running = true;
    }
}
