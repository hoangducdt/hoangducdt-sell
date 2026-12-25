pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import qs.config
import "../lib/docker.js" as D
import "../lib/dockerstack.js" as S
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string script: Quickshell.shellDir + "/scripts/docker-stack.sh"
    readonly property var saved: S.dirs(Config.get("docker.stacks", []))
    property string _text: ""
    readonly property var list: S.parse(_text, Docker.data.containers)
    property int users: 0

    property string busy: ""
    property var lines: []
    property string error: ""
    property string errorOf: ""

    property string editing: ""
    property string file: ""
    property string md5: ""
    property string loaded: ""
    property string editError: ""
    property bool savedNow: false
    property string _writing: ""
    readonly property bool writing: writer.running
    signal opened

    function acquire(): void { users++; refresh(); }
    function release(): void { users = Math.max(0, users - 1); }
    function refresh(): void { lister.rerun(); }
    readonly property string _savedKey: saved.join("\n")
    on_SavedKeyChanged: if (users > 0) Qt.callLater(refresh)

    function add(path: string): void {
        const d = S.cleanDir(path, Paths.home);
        error = ""; errorOf = "";
        if (!d || saved.indexOf(d) >= 0) return;
        finder.running = false;
        finder.dir = d;
        finder.command = Proc.run([script, "find", d]); finder.running = true;
    }
    function forget(dir: string): void { Config.set("docker.stacks", saved.filter(d => d !== dir)); }

    function run(action: string, stack: var): void {
        const a = S.runArgv(script, action, stack);
        if (!a || runner.running) return;
        busy = stack.id; error = ""; errorOf = stack.id; lines = [];
        runner.command = Proc.run(a); runner.running = true;
    }

    function edit(stack: var, name: string): void {
        reader.running = false;
        editing = stack.id; file = name; md5 = ""; loaded = ""; editError = ""; savedNow = false;
        reader.command = Proc.run(S.readArgv(script, stack, name)); reader.running = true;
    }
    function closeEdit(): void { reader.running = false; editing = ""; file = ""; md5 = ""; loaded = ""; editError = ""; savedNow = false; }
    function save(stack: var, text: string): void {
        if (writer.running || !md5) return;
        editError = ""; savedNow = false; _writing = text;
        writer.command = Proc.run(S.writeArgv(script, stack, file, md5));
        writer.stdinEnabled = true;
        writer.running = true;
    }
    function _say(text: string): string { const e = S.errorOf(text); return e.key ? I18n.tr(e.key) : e.raw; }

    Timer { interval: 10000; repeat: true; running: root.users > 0; onTriggered: root.refresh() }
    RerunProcess {
        id: lister
        command: Proc.run(S.listArgv(root.script, root.saved))
        stdout: StdioCollector { onStreamFinished: root._text = text }
    }
    Process {
        id: finder
        property string dir: ""
        stdout: StdioCollector { id: foundOut }
        stderr: StdioCollector { id: foundErr }
        onExited: code => {
            if (code !== 0) root.error = root._say(foundErr.text);
            else if (!foundOut.text.trim()) root.error = I18n.tr(S.ERRORS.none);
            else if (root.saved.indexOf(dir) < 0) Config.set("docker.stacks", root.saved.concat([dir]));
        }
    }
    Process {
        id: runner
        stdout: SplitParser { onRead: line => root.lines = D.logPush(root.lines, [D.logLine(line)]) }
        stderr: SplitParser { onRead: line => root.lines = D.logPush(root.lines, [D.logLine(line)]) }
        onExited: code => {
            root.error = code === 0 ? "" : root._say(root.lines.filter(l => l.trim()).slice(-3).join("\n")) || I18n.tr("Lỗi %1").arg(code);
            if (code === 0) root.errorOf = "";
            root.busy = "";
            Docker.refresh(); root.refresh();
        }
    }
    Process {
        id: reader
        stdout: StdioCollector { id: readOut }
        stderr: StdioCollector { id: readErr }
        onExited: code => {
            const r = code === 0 ? S.parseFile(readOut.text) : null;
            if (!r) { root.editError = root._say(readErr.text); return; }
            root.md5 = r.md5; root.loaded = r.text;
            root.opened();
        }
    }
    Process {
        id: writer
        stdinEnabled: true
        stdout: StdioCollector { id: wroteOut }
        stderr: StdioCollector { id: wroteErr }
        onStarted: { write(root._writing); stdinEnabled = false; }
        onExited: code => {
            if (code !== 0) { root.editError = root._say(wroteErr.text) || I18n.tr("Lỗi %1").arg(code); return; }
            root.md5 = wroteOut.text.trim(); root.loaded = root._writing; root.savedNow = true;
            root.refresh();
        }
    }
}
