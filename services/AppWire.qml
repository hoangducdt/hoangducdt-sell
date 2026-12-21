import QtQuick
import Quickshell
import Quickshell.Io
import qs.components

Scope {
    id: root
    property string kind: ""
    property string file: ""
    property string path: ""
    property bool needFile: false
    property var edit: null
    property string lastWritten: ""

    function apply(): void { reader.rerun(); }

    RerunProcess {
        id: reader
        command: ["sh", "-c", '[ -f "$1" ] && cat "$1" || { [ -e "$1" ] || echo "@missing"; }', "sh", root.file]
        stdout: StdioCollector {
            onStreamFinished: {
                const missing = text === "@missing\n";
                if (missing && root.needFile) return;
                const old = missing ? "" : text;
                const now = root.edit ? root.edit(old) : old;
                if (now === old || now === root.lastWritten) return;
                root.lastWritten = now;
                const job = { content: now, expect: missing ? "none" : Qt.md5(old) };
                if (writer.running) writer.queued = job; else writer.start(job);
            }
        }
    }
    signal written()
    Process {
        id: writer
        property var queued: null
        property string content: ""
        function start(job: var): void {
            content = job.content;
            command = [Quickshell.shellDir + "/scripts/app-cfg-write.sh", root.kind, "--expect", job.expect].concat(root.path ? ["--path", root.path] : []);
            stdinEnabled = true;
            running = true;
        }
        onStarted: { write(content); stdinEnabled = false; }
        onExited: (code) => {
            if (code === 0) root.written();
            else if (code === 3) { root.lastWritten = ""; root.apply(); }
            if (queued) { const j = queued; queued = null; start(j); }
        }
        stderr: StdioCollector { onStreamFinished: if (text.trim()) console.warn("[sell] colours for " + root.kind + ":", text.trim()) }
    }
}
