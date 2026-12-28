pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/processes.js" as Ps
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var ports: []
    property var procs: []
    property bool loaded: false
    property int shellPid: 0
    property var termed: ({})

    function refresh(): void {
        if (!shellPidProc.running && !shellPid) shellPidProc.running = true;
        if (!ss.running) ss.running = true;
        if (!ps.running) ps.running = true;
    }
    function kill(pids: var): void {
        const force = pids.every(p => termed[p]);
        const argv = Ps.killAllArgv(pids, force, procs, shellPid);
        if (!argv) { later.restart(); return; }
        const t = Object.assign({}, termed);
        for (const p of procs) if (pids.includes(p.pid)) t[p.pid] = Ps.mark(p);
        termed = t;
        Quickshell.execDetached(argv);
        later.restart();
    }
    Timer { id: later; interval: 700; onTriggered: root.refresh() }

    Process { id: shellPidProc; command: ["sh", "-c", "echo $PPID"]; stdout: StdioCollector { onStreamFinished: root.shellPid = parseInt(text) || 0 } }
    Process {
        id: ss
        command: Proc.run(Ps.SS_ARGV)
        stdout: StdioCollector { onStreamFinished: root.ports = Ps.parseSs(text) }
    }
    Process {
        id: ps
        command: Proc.run(Ps.PS_ARGV)
        stdout: StdioCollector {
            onStreamFinished: {
                root.procs = Ps.parsePs(text);
                root.loaded = true;
                const t = {};
                for (const p of root.procs) if (root.termed[p.pid] === Ps.mark(p)) t[p.pid] = root.termed[p.pid];
                root.termed = t;
            }
        }
    }
}
