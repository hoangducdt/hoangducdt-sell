pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import "../lib/templates.js" as T
import "../lib/export.js" as Export
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string dir: Paths.configDir + "/templates"
    readonly property string examples: Quickshell.shellDir + "/templates/apps"
    property var files: []
    property var problems: []
    property var queue: []
    property var found: []
    property var issues: []
    property var outs: []
    property bool again: false

    function run(): void {
        off = false;
        if (lister.running || queue.length || reader.running || writer.running || pruner.running) { again = true; return; }
        lister.running = true;
    }
    property bool off: false
    property bool pruned: false
    function prune(): void {
        if (off) return;
        off = true; again = false; queue = []; pruned = false;
        pruneAll();
    }
    function pruneAll(): void {
        if (!off || pruned || lister.running || reader.running || writer.running || pruner.running) return;
        pruned = true;
        pruner.command = ["bash", Quickshell.shellDir + "/scripts/template-write.sh", "--prune"];
        pruner.running = true;
    }
    function openDir(): void { Quickshell.execDetached(["sh", "-c", 'mkdir -p "$1" && exec xdg-open "$1"', "sh", dir]); }
    function addExamples(): void {
        Quickshell.execDetached(["sh", "-c", 'mkdir -p "$2" && cp -n -- "$1"/* "$2"/', "sh", examples, dir]);
        exampleRun.restart();
    }
    Timer { id: exampleRun; interval: 500; onTriggered: root.run() }

    function next(): void {
        if (off) { pruneAll(); return; }
        if (!queue.length) {
            files = found; problems = issues;
            pruner.command = ["bash", Quickshell.shellDir + "/scripts/template-write.sh", "--prune"].concat(outs);
            pruner.running = true;
            return;
        }
        const name = queue[0];
        queue = queue.slice(1);
        reader.name = name;
        reader.command = Proc.run(["cat", "--", dir + "/" + name]);
        reader.running = true;
    }
    function fail(name: string, what: string): void { issues = issues.concat([name + ": " + what]); }

    Process {
        id: lister
        command: ["sh", "-c", '[ -d "$1" ] || exit 0; cd "$1" && for f in *; do [ -f "$f" ] && [ ! -L "$f" ] && printf "%s\\n" "$f"; done; :', "sh", root.dir]
        stdout: StdioCollector {
            onStreamFinished: {
                if (root.off) { root.pruneAll(); return; }
                root.found = text.split("\n").filter(l => l && !l.startsWith(".")).slice(0, 50);
                root.issues = [];
                root.outs = [];
                root.queue = root.found;
                root.next();
            }
        }
    }
    Process {
        id: reader
        property string name: ""
        stdout: StdioCollector {
            onStreamFinished: {
                if (root.off) { root.next(); return; }
                const p = T.parse(text);
                const out = T.resolveOutput(p.output, Paths.home, root.dir);
                if (!p.output) { root.fail(reader.name, I18n.tr("thiếu dòng sell-output:")); root.next(); return; }
                if (!out) { root.fail(reader.name, I18n.tr("đường ra phải nằm trong thư mục nhà")); root.next(); return; }
                root.outs = root.outs.concat([out]);
                const r = T.render(p.body, Theme.colors, Theme.mode, Export.terminalPalette(Theme.colors, Theme.mode));
                if (r.unknown.length) root.fail(reader.name, I18n.tr("không biết tên màu: ") + r.unknown.join(", "));
                writer.content = r.text;
                writer.name = reader.name;
                writer.command = ["bash", Quickshell.shellDir + "/scripts/template-write.sh", out];
                writer.stdinEnabled = true;
                writer.running = true;
            }
        }
    }
    Process {
        id: pruner
        onExited: { if (root.off) root.pruneAll(); else if (root.again) { root.again = false; root.run(); } }
        stderr: StdioCollector { onStreamFinished: if (text.trim()) console.warn("[sell] template prune:", text.trim()) }
    }
    Process {
        id: writer
        property string content: ""
        property string name: ""
        onStarted: { write(content); stdinEnabled = false; }
        onExited: code => { if (code !== 0) root.fail(name, I18n.tr("không ghi được (mã %1)").arg(code)); root.next(); }
        stderr: StdioCollector { onStreamFinished: if (text.trim()) console.warn("[sell] template:", text.trim()) }
    }
}
