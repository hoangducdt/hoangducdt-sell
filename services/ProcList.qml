pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/processes.js" as Ps
import "../lib/proc.js" as Proc

// 6.81: what "/port" and "/kill" in the launcher list (lib/processes.js): listening sockets (`ss`) and
// the user's processes (`ps`), read when one of them is opened and again after a kill — nothing in
// the background. A process sent TERM that is still there is offered KILL next.
Singleton {
    id: root

    property var ports: []
    property var procs: []
    property bool loaded: false
    property int shellPid: 0
    property var termed: ({})           // pid → true: sent TERM

    function refresh(): void {
        if (!shellPidProc.running && !shellPid) shellPidProc.running = true;
        if (!ss.running) ss.running = true;
        if (!ps.running) ps.running = true;
    }
    // TERM (KILL for the ones already sent TERM and still there); re-read a moment later
    function kill(pids: var): void {
        const force = pids.every(p => termed[p]);
        const argv = Ps.killAllArgv(pids, force, procs, shellPid);
        if (!argv) return;
        const t = Object.assign({}, termed);
        for (const p of pids) t[p] = true;
        termed = t;
        Quickshell.execDetached(argv);
        later.restart();
    }
    Timer { id: later; interval: 700; onTriggered: root.refresh() }

    Process { id: shellPidProc; command: ["sh", "-c", "echo $PPID"]; stdout: StdioCollector { onStreamFinished: root.shellPid = parseInt(text) || 0 } }
    Process {
        id: ss
        command: Proc.run(Ps.SS_ARGV)   // (Proc.run: ends even when ss is missing — 4.20.1)
        stdout: StdioCollector { onStreamFinished: root.ports = Ps.parseSs(text) }
    }
    Process {
        id: ps
        command: Proc.run(Ps.PS_ARGV)
        stdout: StdioCollector {
            onStreamFinished: {
                root.procs = Ps.parsePs(text);
                root.loaded = true;
                // the ones gone are forgotten
                const t = {};
                for (const p of root.procs) if (root.termed[p.pid]) t[p.pid] = true;
                root.termed = t;
            }
        }
    }
}
