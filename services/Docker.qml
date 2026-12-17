pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/docker.js" as D
import "../lib/proc.js" as Proc

// 6.153: the dashboard's Docker tab (docs/6.153-docker-panel.md; lib/docker.js) — read once at start (is Docker
// there: the tab shows only then), again every 5 s while the tab is shown and after every action. Start /
// stop / restart a container, its last lines of log, prune the dangling images.
Singleton {
    id: root

    property var data: ({ state: "", reason: "", version: "", containers: [], images: [], df: [] })
    readonly property bool installed: data.state === "ok" || data.state === "noaccess"
    property int users: 0
    property string busy: ""          // the container id an action runs on
    property string error: ""
    property string logsOf: ""
    property string logText: ""

    function acquire(): void { users++; refresh(); }
    function release(): void { users = Math.max(0, users - 1); }
    function refresh(): void { if (!reader.running) reader.running = true; }
    Component.onCompleted: refresh()
    Timer { interval: 5000; repeat: true; running: root.users > 0; onTriggered: root.refresh() }

    Process {
        id: reader
        command: Proc.run(D.readArgv())
        stdout: StdioCollector { onStreamFinished: root.data = D.parse(text) }
    }
    function act(action: string, id: string): void {
        const a = D.actionArgv(action, id);
        if (!a || actor.running) return;
        busy = id; error = "";
        actor.command = Proc.run(a); actor.running = true;
    }
    function prune(): void {
        if (actor.running) return;
        busy = "prune"; error = "";
        actor.command = Proc.run(D.pruneArgv()); actor.running = true;
    }
    Process {
        id: actor
        stderr: StdioCollector { id: actErr }
        onExited: code => { root.error = code === 0 ? "" : actErr.text.trim().split("\n").pop(); root.busy = ""; root.refresh(); if (root.logsOf) root.showLogs(root.logsOf); }
    }
    function showLogs(id: string): void {
        const a = D.logsArgv(id, 200);
        if (!a) return;
        logsOf = id; logText = "";
        logger.running = false;
        logger.command = Proc.run(["sh", "-c", 'exec "$@" 2>&1', "sh"].concat(a)); logger.running = true;
    }
    function hideLogs(): void { logsOf = ""; logText = ""; }
    Process {
        id: logger
        stdout: StdioCollector { onStreamFinished: root.logText = text }
    }
}
