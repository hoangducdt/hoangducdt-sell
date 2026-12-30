import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import "../../../lib/disks.js" as D

Item {
    id: root

    property int nextId: 1
    property string failure: ""
    property var snapshot: null
    property var queue: []
    property bool dead: false

    signal snapReceived(var snap)
    signal canFormatReceived(var cap)
    signal smartReceived(string drivePath, var smart)
    signal benchReceived(string path, var result)
    signal progressReceived(string op, real done, real total)
    signal opDone(var msg)
    signal opError(string op, string code, string message)

    function send(line: string): void {
        if (!line) return;
        if (dead) { opError("", "failed", I18n.tr("Chương trình nền đã dừng")); return; }
        if (proc.started) proc.write(line + "\n");
        else queue = queue.concat([line]);
    }
    function refresh(): void { send(D.refreshLine(nextId++)); }
    function restart(): void { failure = ""; dead = false; proc.running = true; }

    function handle(line: string): void {
        let m;
        try { m = JSON.parse(line); } catch (e) { return; }
        if (!m || !m.ev) return;
        if (m.ev === "snapshot") {
            snapshot = m.snapshot || null;
            snapReceived(snapshot);
        } else if (m.ev === "canFormat") {
            canFormatReceived(m.cap || null);
        } else if (m.ev === "smart") {
            smartReceived(m.drivePath || "", m.smart || null);
        } else if (m.ev === "benchmark") {
            benchReceived(m.path || "", m.result || null);
        } else if (m.ev === "progress") {
            progressReceived(m.op || "", Number(m.done) || 0, Number(m.total) || 0);
        } else if (m.ev === "ok") {
            opDone(m);
        } else if (m.ev === "error") {
            opError(m.op || "", m.code || "failed", m.message || "");
        }
    }

    Process {
        id: proc
        running: true
        stdinEnabled: true
        command: D.helperArgv(Quickshell.shellDir, D.binDir(Quickshell.env("SELL_FILES_BINDIR"), Paths.home))
        stdout: SplitParser { onRead: line => root.handle(line) }
        stderr: StdioCollector { id: err }
        property bool started: false
        onStarted: {
            started = true;
            const q = root.queue;
            root.queue = [];
            for (let i = 0; i < q.length; i++) write(q[i] + "\n");
        }
        onExited: code => {
            started = false;
            root.dead = true;
            const last = err.text.trim().split("\n").pop();
            root.failure = code === 4
                ? I18n.tr("Chưa build được chương trình nền (cần Go)") + (last ? ": " + last : "")
                : I18n.tr("Chương trình nền đã dừng") + (last ? ": " + last : "");
        }
    }
}
