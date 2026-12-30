import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/appcfg.js" as C
import "../lib/proc.js" as Proc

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
            const r = C.wireExit(code, root.lastWritten, writer.content);
            root.lastWritten = r.lastWritten;
            if (code === 0) root.written();
            if (r.reapply) root.apply();
            if (r.failed) Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Không áp được màu cho %1").arg(root.kind), (errs.text.trim().split("\n").pop() || I18n.tr("Lỗi %1").arg(code)) + "\n" + root.file, { icon: "dialog-warning" }));
            if (queued) { const j = queued; queued = null; start(j); }
        }
        stderr: StdioCollector { id: errs; onStreamFinished: if (text.trim()) console.warn("[sell] colours for " + root.kind + ":", text.trim()) }
    }
}
