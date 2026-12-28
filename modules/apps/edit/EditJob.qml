import QtQuick
import Quickshell.Io

Process {
    id: job

    property var waiting: []
    property var current: null
    property string got: ""

    function go(argv: var, input: var, done: var): void { waiting = waiting.concat([{ argv, input, done }]); next(); }
    function next(): void {
        if (current || !waiting.length) return;
        current = waiting[0];
        waiting = waiting.slice(1);
        got = "";
        command = current.argv;
        stdinEnabled = typeof current.input === "string";
        running = true;
    }

    onStarted: if (stdinEnabled) { write(current.input); stdinEnabled = false; }
    stdout: StdioCollector { onStreamFinished: job.got = text }
    onExited: code => {
        const was = current;
        current = null;
        if (was.done) was.done(code, got);
        Qt.callLater(next);
    }
}
