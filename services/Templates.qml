pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import "../lib/templates.js" as T
import "../lib/proc.js" as Proc

// Colour templates of your own (5.83, lib/templates.js): every file in ~/.config/hoangducdt/templates/
// rendered with the shell's colours to the path its "sell-output:" line names, through
// scripts/template-write.sh (inside home only, a file it didn't write is backed up first).
// Run by ThemeExport when the colours change (appearance.export.templates); one file at a time.
Singleton {
    id: root

    readonly property string dir: Paths.configDir + "/templates"
    readonly property string examples: Quickshell.shellDir + "/templates/apps"
    property var files: []          // template names found by the last run
    property var problems: []       // ["name: what is wrong"] from the last run
    property var queue: []
    property var found: []
    property var issues: []
    property bool again: false

    function run(): void {
        if (lister.running || queue.length || reader.running || writer.running) { again = true; return; }
        lister.running = true;
    }
    function openDir(): void { Quickshell.execDetached(["sh", "-c", 'mkdir -p "$1" && exec xdg-open "$1"', "sh", dir]); }
    // the bundled examples (btop, fuzzel, Vesktop, fzf) copied in — never over a template already there
    function addExamples(): void {
        Quickshell.execDetached(["sh", "-c", 'mkdir -p "$2" && cp -n -- "$1"/* "$2"/', "sh", examples, dir]);
        exampleRun.restart();
    }
    Timer { id: exampleRun; interval: 500; onTriggered: root.run() }

    function next(): void {
        if (!queue.length) {
            files = found; problems = issues;
            if (again) { again = false; run(); }
            return;
        }
        const name = queue[0];
        queue = queue.slice(1);
        reader.name = name;
        reader.command = Proc.run(["cat", "--", dir + "/" + name]);
        reader.running = true;
    }
    function fail(name: string, what: string): void { issues = issues.concat([name + ": " + what]); }

    // the folder's plain files (no hidden ones, no names with a line break)
    Process {
        id: lister
        command: ["sh", "-c", '[ -d "$1" ] || exit 0; cd "$1" && for f in *; do [ -f "$f" ] && [ ! -L "$f" ] && printf "%s\\n" "$f"; done; :', "sh", root.dir]
        stdout: StdioCollector {
            onStreamFinished: {
                root.found = text.split("\n").filter(l => l && !l.startsWith(".")).slice(0, 50);
                root.issues = [];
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
                const p = T.parse(text);
                const out = T.resolveOutput(p.output, Paths.home, root.dir);
                if (!p.output) { root.fail(reader.name, I18n.tr("thiếu dòng sell-output:")); root.next(); return; }
                if (!out) { root.fail(reader.name, I18n.tr("đường ra phải nằm trong thư mục nhà")); root.next(); return; }
                const r = T.render(p.body, Theme.colors, Theme.mode);
                if (r.unknown.length) root.fail(reader.name, I18n.tr("không biết tên màu: ") + r.unknown.join(", "));
                writer.content = r.text;
                writer.name = reader.name;
                writer.command = [Quickshell.shellDir + "/scripts/template-write.sh", out];
                writer.stdinEnabled = true;
                writer.running = true;
            }
        }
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
