pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// App configs editable from Settings: Claude Code settings.json, starship.toml, config.fish,
// kitty.conf. Writes go through scripts/app-cfg-write.sh (backup + syntax check, restored on error).
Singleton {
    id: root

    readonly property var files: ({
        claude: Paths.home + "/.claude/settings.json",
        claudemd: Paths.home + "/.claude/CLAUDE.md",
        starship: Quickshell.env("STARSHIP_CONFIG") || Paths.configHome + "/starship.toml",
        fish: Paths.configHome + "/fish/config.fish",
        kitty: Paths.configHome + "/kitty/kitty.conf"
    })
    property var texts: ({})
    property var exists: ({})
    property string message: ""
    property bool messageOk: false    // last message is a success (message text is translated)
    property string messageKind: ""
    property bool busy: false

    function text(k: string): string { return texts[k] ?? ""; }
    // queued like NiriCfg: successive edits apply to the text as last written
    property var queue: []
    function edit(k: string, fn: var): void {
        queue = queue.concat([{ key: k, fn }]);
        if (!busy) next();
    }
    function next(): void {
        while (queue.length) {
            const job = queue[0];
            queue = queue.slice(1);
            const cur = text(job.key);
            let nt;
            try { nt = job.fn(cur); } catch (e) { message = I18n.tr("Lỗi khi sửa: ") + e; messageOk = false; continue; }
            if (nt === cur) continue;
            busy = true;
            writer.kind = job.key;
            writer.content = nt;
            writer.exitedOk = false;
            // written only over the text this edit was made on (the shell's colours may write too)
            writer.command = [Quickshell.shellDir + "/scripts/app-cfg-write.sh", job.key, "--expect", exists[job.key] ? Qt.md5(cur) : "none"];
            writer.running = true;
            return;
        }
    }
    function reload(k: string): void { readers.objectAt(Object.keys(files).indexOf(k))?.reload(); }

    Instantiator {
        id: readers
        model: Object.keys(root.files)
        delegate: FileView {
            required property string modelData
            path: root.files[modelData]
            watchChanges: true
            printErrors: false
            onFileChanged: reload()
            onLoaded: {
                const t = Object.assign({}, root.texts); t[modelData] = text(); root.texts = t;
                const e = Object.assign({}, root.exists); e[modelData] = true; root.exists = e;
            }
        }
    }
    Process {
        id: writer
        property string kind: ""
        property string content: ""
        property bool exitedOk: false
        stdinEnabled: true
        onStarted: { write(content); stdinEnabled = false; }
        stderr: StdioCollector { id: werr }
        onExited: code => {
            exitedOk = true;
            stdinEnabled = true;
            if (code === 0) {
                const t = Object.assign({}, root.texts); t[kind] = content; root.texts = t;
                const e = Object.assign({}, root.exists); e[kind] = true; root.exists = e;
            } else root.queue = [];
            root.messageKind = kind;
            root.messageOk = code === 0;
            root.message = code === 0 ? I18n.tr("Đã lưu ") + root.files[kind].replace(Paths.home, "~") + I18n.tr(" (có sao lưu)")
                         : code === 3 ? I18n.tr("File vừa đổi ở nơi khác — đã tải lại, hãy sửa và lưu lại")
                         : code === 2 ? I18n.tr("Lỗi cú pháp, không lưu: ") + werr.text.trim().split("\n").slice(-2).join(" ")
                         : I18n.tr("Không ghi được: ") + werr.text.trim();
            root.busy = false;
            root.reload(kind);
            root.next();
        }
        onRunningChanged: if (!running && root.busy && !exitedOk) {
            root.busy = false; root.queue = []; stdinEnabled = true;
            root.messageOk = false;
            root.message = I18n.tr("Không chạy được trình ghi cấu hình");
            root.reload(kind);
        }
    }
}
