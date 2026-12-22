import Quickshell.Io

Process {
    property var queued: null
    function ask(args: var): void {
        if (running) { queued = args; return; }
        command = args;
        running = true;
    }
    onExited: {
        if (!queued) return;
        command = queued;
        queued = null;
        running = true;
    }
}
