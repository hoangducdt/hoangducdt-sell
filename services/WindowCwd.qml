pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/wincwd.js" as W

Singleton {
    id: root

    property string dir: ""
    readonly property string home: Quickshell.env("HOME") ?? ""
    property bool wantTerminal: false

    function refresh(): void { if (!ps.running && !cwd.running) ps.running = true; else again = true; }
    property bool again: false
    function terminal(): void { wantTerminal = true; refresh(); }
    function done(d: string): void {
        dir = d || home;
        if (wantTerminal) { wantTerminal = false; Quickshell.execDetached(W.here(dir, Config.terminal())); }
        if (again) { again = false; refresh(); }
    }

    readonly property int pid: Niri.focusedWindow?.pid ?? 0
    onPidChanged: settle.restart()
    Timer { id: settle; interval: 400; onTriggered: root.refresh() }

    Process {
        id: ps
        command: ["sh", "-c", "exec ps -eo pid=,ppid=,etimes=,comm="]
        stdout: StdioCollector {
            onStreamFinished: {
                const p = W.pick(text, root.pid);
                if (!p) { root.done(""); return; }
                root.cwdPid = String(p);
                cwd.running = true;
            }
        }
    }
    property string cwdPid: ""
    Process {
        id: cwd
        command: ["sh", "-c", 'readlink -- "/proc/$1/cwd"', "sh", root.cwdPid]
        stdout: StdioCollector { onStreamFinished: root.done(text.trim()) }
    }
}
