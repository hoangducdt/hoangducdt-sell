pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/kdl.js" as K

// The user's niri config files (cfg/*.kdl, usually symlinks into dotfiles), read and edited in
// place from Settings. Writes go through scripts/niri-cfg-write.sh (backup + `niri validate`,
// restored on error).
Singleton {
    id: root

    readonly property string dir: Paths.configHome + "/niri"
    // key → file (relative to the niri dir)
    readonly property var files: ({ input: "cfg/input.kdl", layout: "cfg/layout.kdl", animation: "cfg/animation.kdl", rules: "cfg/rules.kdl", misc: "cfg/misc.kdl", autostart: "cfg/autostart.kdl" })
    property var texts: ({})          // key → current text
    property string message: ""
    property bool messageOk: false    // last message is a success (message text is translated)
    property bool busy: false

    function text(key: string): string { return texts[key] ?? ""; }
    function tree(key: string): var { return K.parse(text(key)); }
    function load(key: string): void { readers.objectAt(Object.keys(files).indexOf(key))?.reload(); }

    // Edits are queued: each function is applied to the text as last written, so quick
    // successive changes (two switches, two fields) are never lost.
    property var queue: []
    // every queued edit ends with this: written, rejected, a no-op or a failing edit function
    signal jobDone(string key)
    function edit(key: string, fn: var): void {
        queue = queue.concat([{ key, fn }]);
        if (!busy) next();
    }
    function next(): void {
        while (queue.length) {
            const job = queue[0];
            queue = queue.slice(1);
            const cur = text(job.key);
            let nt;
            try { nt = job.fn(cur); } catch (e) { message = I18n.tr("Lỗi khi sửa: ") + e; messageOk = false; jobDone(job.key); continue; }
            if (nt === cur) { jobDone(job.key); continue; }
            busy = true;
            writer.key = job.key;
            writer.content = nt;
            writer.exitedOk = false;
            writer.command = [Quickshell.shellDir + "/scripts/niri-cfg-write.sh", dir + "/" + files[job.key]];
            writer.running = true;
            return;
        }
    }
    function setValue(key: string, path: var, raw: string): void { edit(key, t => K.setValue(t, path, raw)); }
    function remove(key: string, path: var): void { edit(key, t => K.remove(t, path)); }
    function add(key: string, parentPath: var, line: string): void { edit(key, t => parentPath.length ? K.add(t, parentPath, line) : t.replace(/\s*$/, "\n") + line + "\n"); }

    // Instantiator (not Repeater): a Singleton is not an Item, a Repeater here creates nothing
    Instantiator {
        id: readers
        model: Object.keys(root.files)
        delegate: FileView {
            required property string modelData
            path: root.dir + "/" + root.files[modelData]
            watchChanges: true
            printErrors: false
            onFileChanged: reload()
            onLoaded: { const t = Object.assign({}, root.texts); t[modelData] = text(); root.texts = t; }
        }
    }
    Process {
        id: writer
        property string key: ""
        property string content: ""
        property bool exitedOk: false
        stdinEnabled: true
        onStarted: { write(content); stdinEnabled = false; }   // EOF → the script reads it all
        stderr: StdioCollector { id: werr }
        onExited: code => {
            exitedOk = true;
            stdinEnabled = true;
            if (code === 0) { const t = Object.assign({}, root.texts); t[key] = content; root.texts = t; }
            else root.queue = [];          // later edits were based on the rejected text
            root.messageOk = code === 0;
            root.message = code === 0 ? I18n.tr("Đã lưu ") + root.files[key] + I18n.tr(" (có sao lưu)")
                         : code === 2 ? I18n.tr("niri báo lỗi, không lưu: ") + werr.text.trim().split("\n").slice(-2).join(" ")
                         : I18n.tr("Không ghi được: ") + werr.text.trim();
            root.busy = false;
            root.load(key);
            root.jobDone(key);
            root.next();
        }
        // a process that never starts emits no `exited`
        onRunningChanged: if (!running && root.busy && !exitedOk) {
            root.busy = false; root.queue = []; stdinEnabled = true;
            root.messageOk = false;
            root.message = I18n.tr("Không chạy được trình ghi cấu hình");
            root.load(key);
            root.jobDone(key);
        }
    }
}
