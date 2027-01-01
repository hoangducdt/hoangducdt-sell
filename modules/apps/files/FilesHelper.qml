import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import "../../../lib/filebrowser.js" as FB

Item {
    id: root

    property int nextId: 1
    property string failure: ""
    readonly property bool alive: proc.running

    signal listed(int id, string dir, var entries, bool partial)
    signal marked(int id, var marks)
    signal failed(int id, string code)
    signal thumbMade(string path, string file)
    signal dirChanged(string dir)
    signal jobDone(var m)
    signal jobProgress(var m)
    signal jobClash(var m)
    signal jobLink(var m)
    signal cloudState(var m)
    signal statted(int id, var kinds)
    signal stamped(int id, var stamps)
    signal archiveEvent(var m)

    property var queue: []
    property var pending: []
    property bool dead: false
    function send(line: string): void {
        const id = FB.lineId(line);
        if (dead && id !== undefined) { Qt.callLater(() => failed(id, "dead")); return; }
        pending = FB.waiting(pending, line);
        if (proc.started) proc.write(line + "\n");
        else queue = FB.enqueue(queue, line, 50);
    }
    function list(dir: string): int { const id = nextId++; send(FB.listLine(id, dir)); return id; }
    function watch(dirs: var): void { send(FB.watchLine(dirs)); }
    function lstat(paths: var): int { const id = nextId++; send(JSON.stringify({ id, op: "lstat", src: paths })); return id; }
    function stamps(paths: var): int { const id = nextId++; send(JSON.stringify({ id, op: "stamps", src: paths })); return id; }
    function thumbs(entries: var): void { send(FB.thumbsLine(entries)); }
    function restart(): void { failure = ""; dead = false; proc.running = true; }

    function handle(line: string): void {
        const m = FB.parse(line);
        if (!m) return;
        pending = FB.settled(pending, m);
        if (m.ev === "list") listed(m.id, m.dir, m.entries || [], m.partial === true);
        else if (m.ev === "marks") marked(m.id, m.marks || []);
        else if (m.ev === "error") failed(m.id ?? 0, String(m.code || ""));
        else if (m.ev === "thumb") thumbMade(m.path, m.file || "");
        else if (m.ev === "changed") dirChanged(m.dir);
        else if (m.ev === "done") jobDone(m);
        else if (m.ev === "progress") jobProgress(m);
        else if (m.ev === "clash" || m.ev === "short") jobClash(m);
        else if (m.ev === "link") jobLink(m);
        else if (m.ev === "cloudstate") cloudState(m);
        else if (m.ev === "lstat") statted(m.id, m.kinds || []);
        else if (m.ev === "stamps") stamped(m.id, m.stamps || []);
        else if (m.ev === "archiveList" || m.ev === "archivePreview" || m.ev === "archiveOpened" || m.ev === "archiveOk" || m.ev === "archiveError") archiveEvent(m);
    }

    Process {
        id: proc
        running: true
        stdinEnabled: true
        command: FB.helperArgv(Quickshell.shellDir, FB.binDir(Quickshell.env("SELL_FILES_BINDIR"), Paths.home))
        stdout: SplitParser { onRead: line => root.handle(line) }
        stderr: StdioCollector { id: err }
        property bool started: false
        onStarted: {
            started = true;
            const q = root.queue;
            root.queue = [];
            for (const l of q) write(l + "\n");
        }
        onExited: code => {
            started = false;
            root.dead = true;
            root.queue = root.queue.filter(l => FB.lineId(l) === undefined);
            const gone = root.pending;
            root.pending = [];
            for (const id of gone) root.failed(id, "dead");
            const last = err.text.trim().split("\n").pop();
            root.failure = code === 4 ? I18n.tr("Chưa build được chương trình nền (cần Go)") + (last ? ": " + last : "") : I18n.tr("Chương trình nền đã dừng") + (last ? ": " + last : "");
        }
    }
}
