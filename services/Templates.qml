pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import "../lib/templates.js" as T
import "../lib/export.js" as Export
import "../lib/proc.js" as Proc

// Colour templates of your own (5.83, lib/templates.js): every file in ~/.config/hoangducdt/templates/
// rendered with the shell's colours to the path its "sell-output:" line names, through
// scripts/template-write.sh (inside home only, a file it didn't write is backed up first).
// Run by ThemeExport when the colours change (appearance.export.templates); one file at a time. After
// a run, outputs written before that no template names now go away again (prune: template-write.sh
// --prune, only when unchanged since written); templates off → all of them (audit 7 R4#F2).
Singleton {
    id: root

    readonly property string dir: Paths.configDir + "/templates"
    readonly property string examples: Quickshell.shellDir + "/templates/apps"
    property var files: []          // template names found by the last run
    property var problems: []       // ["name: what is wrong"] from the last run
    property var queue: []
    property var found: []
    property var issues: []
    property var outs: []           // outputs of this run's templates (kept by the prune)
    property bool again: false

    function run(): void {
        off = false;
        if (lister.running || queue.length || reader.running || writer.running || pruner.running) { again = true; return; }
        lister.running = true;
    }
    // every output taken away (templates turned off): once, until they run again. A run still going stops
    // first — the file in hand is written, then all of them pruned (audit 8 R1#M1: the run went on writing
    // after the prune, and nothing pruned again)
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
    // the bundled examples (btop, fuzzel, Vesktop, fzf, Alacritty, foot, Ghostty, WezTerm, nvim, pywal) copied in — never over a template already there
    function addExamples(): void {
        Quickshell.execDetached(["sh", "-c", 'mkdir -p "$2" && cp -n -- "$1"/* "$2"/', "sh", examples, dir]);
        exampleRun.restart();
    }
    Timer { id: exampleRun; interval: 500; onTriggered: root.run() }

    function next(): void {
        if (off) { pruneAll(); return; }
        if (!queue.length) {
            files = found; problems = issues;
            // (the next run waits for it: both rewrite templates.md5)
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

    // the folder's plain files (no hidden ones, no names with a line break)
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
                // (through bash: a script without its x bit — a copy, an archive — never started, the
                // Process never exited and the queue stalled — audit 7)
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
