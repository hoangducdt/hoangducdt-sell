import QtQuick
import Quickshell
import Quickshell.Io
import qs.components

// Makes one app config use the shell's colours (ThemeExport): reads the file, applies `edit`
// (lib/export.js: kittyInclude, gtkImport, starshipApply) and, only when that changes something,
// writes it back through scripts/app-cfg-write.sh <kind> (symlink kept, backup made).
// `needFile`: do nothing when the file doesn't exist yet (starship: no prompt config = nothing to colour).
Scope {
    id: root
    property string kind: ""
    property string file: ""
    property string path: ""           // 6.15.1: the file for a kind that takes --path (Firefox / Zen profiles)
    property bool needFile: false
    property var edit: null            // (text) => text
    property string lastWritten: ""

    function apply(): void { reader.rerun(); }   // (asked while it reads: once more right after)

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
                // the content through stdin (a big file never hits the argv limit), written only over
                // what was read (--expect: a concurrent edit makes it read again instead of losing it)
                const job = { content: now, expect: missing ? "none" : Qt.md5(old) };
                // (a write still running: this one goes when it ends — never dropped)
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
            // the file changed since it was read: read it again and redo the edit on that
            else if (code === 3) { root.lastWritten = ""; root.apply(); }
            if (queued) { const j = queued; queued = null; start(j); }
        }
        stderr: StdioCollector { onStreamFinished: if (text.trim()) console.warn("[sell] colours for " + root.kind + ":", text.trim()) }
    }
}
