pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/ollama.js" as O
import "../lib/proc.js" as Proc

// 6.157.2: the local Ollama (docs/6.157.2-ollama.md; lib/ollama.js) — Settings → Trợ lý AI → "Ollama trên
// máy", only when the `ollama` command is there. Read while the section shows (watching); the service
// through systemctl (polkit asks), the models through the ollama command.
Singleton {
    id: root

    property bool installed: false
    property bool watching: false
    property bool active: false
    property bool enabled: false
    property var models: []            // ollama list rows { name, id, size, modified }
    property var loaded: []            // ollama ps rows { name, size, processor, until, … }
    property string dir: ""            // where the models are kept
    property string pulling: ""        // the model being downloaded
    property string pullText: ""
    property int pullPercent: -1
    property string error: ""
    readonly property bool busy: runner.running
    readonly property string total: O.totalSize(models)

    onWatchingChanged: if (watching) refresh()
    function refresh(): void { if (installed) reader.rerun(); }

    function service(action: string): void { run(O.svcArgv(action)); }
    function remove(name: string): void { run(O.rmArgv(name)); }
    function unload(name: string): void { run(O.stopArgv(name)); }
    function run(argv: var): void {
        if (!argv || runner.running) return;
        error = "";
        runner.command = argv;
        runner.running = true;
    }
    // → "" or why not
    function pull(name: string): string {
        const argv = O.pullArgv(String(name).trim());
        if (!argv) return I18n.tr("Tên model không hợp lệ (vd llama3.2 hoặc qwen2.5:7b)");
        if (puller.running) return I18n.tr("Đang tải %1").arg(pulling);
        if (!active) return I18n.tr("Dịch vụ Ollama chưa chạy");
        error = "";
        pulling = String(name).trim(); pullText = ""; pullPercent = -1;
        puller.command = argv;
        puller.running = true;
        return "";
    }
    function cancelPull(): void { if (puller.running) puller.signal(15); }

    Process {
        running: true
        command: ["sh", "-c", "command -v ollama >/dev/null"]
        onExited: code => { root.installed = code === 0; if (root.watching) root.refresh(); }
    }
    RerunProcess {
        id: reader
        command: Proc.run(["sh", "-c", 'systemctl is-active ' + O.UNIT + '; systemctl is-enabled ' + O.UNIT + ' 2>/dev/null || echo no; '
            + 'echo @@ENV; systemctl show ' + O.UNIT + ' -p Environment --value; echo @@LIST; ollama list 2>/dev/null; echo @@PS; ollama ps 2>/dev/null'])
        stdout: StdioCollector {
            onStreamFinished: {
                const t = text, at = k => t.indexOf(k);
                const head = t.slice(0, Math.max(0, at("@@ENV"))).trim().split("\n");
                root.active = head[0] === "active";
                root.enabled = head[1] === "enabled";
                root.dir = O.modelsDir(O.parseEnv(t.slice(at("@@ENV") + 5, at("@@LIST"))));
                root.models = O.parseTable(t.slice(at("@@LIST") + 6, at("@@PS")));
                root.loaded = O.parseTable(t.slice(at("@@PS") + 4));
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            if (code !== 0) root.error = runErr.text.trim().split("\n").pop().replace(/^Error:\s*/, "") || ("exit " + code);
            root.refresh();
        }
    }
    Process {
        id: puller
        property string failed: ""
        // the progress goes to stderr, each frame starting with "ESC[1G" (cursor to column 1), not a newline;
        // a failure ends it with "Error: …"
        stderr: SplitParser {
            splitMarker: "\u001b[1G"
            onRead: data => {
                const e = /Error:\s*(.+)/.exec(data);
                if (e) { puller.failed = e[1].trim(); return; }
                const s = O.pullStatus(data);
                if (s.text) { root.pullText = s.text; root.pullPercent = s.percent; }
            }
        }
        onStarted: failed = ""
        onExited: code => {
            if (code !== 0 && code !== 143) root.error = puller.failed || ("ollama pull: " + code);
            root.pulling = "";
            root.refresh();
        }
    }
    // the loaded models expire on their own (keep-alive): read again now and then while shown
    Timer {
        interval: 15000
        repeat: true
        running: root.watching && root.installed
        onTriggered: root.refresh()
    }
}
