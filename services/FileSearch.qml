pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/filesearch.js" as F

Singleton {
    id: root

    property string term: ""
    property string shown: ""
    property var results: []
    property bool missing: false
    readonly property bool busy: proc.running || debounce.running
    readonly property int limit: 60

    function query(t: string): void {
        t = t.trim();
        if (t === term) return;
        term = t;
        if (t.length < 2) { debounce.stop(); results = []; shown = t; return; }
        debounce.restart();
    }
    function open(path: string): void { Quickshell.execDetached(["xdg-open", path]); }
    function openFolder(path: string): void { Quickshell.execDetached(["xdg-open", path.slice(0, path.lastIndexOf("/")) || "/"]); }

    property bool pending: false
    function start(): void {
        if (proc.running) { pending = true; proc.running = false; return; }
        proc.ranFor = term;
        proc.command = F.argv(Paths.home, term, limit * 3);
        proc.running = true;
    }
    Timer { id: debounce; interval: 220; onTriggered: root.start() }
    Process {
        id: proc
        property string ranFor: ""
        onRunningChanged: if (!running && root.pending) { root.pending = false; root.start(); }
        stdout: StdioCollector {
            onStreamFinished: {
                if (proc.ranFor !== root.term) return;
                const r = F.parse(text, Paths.home, proc.ranFor, root.limit);
                root.missing = r === null;
                root.results = r ?? [];
                root.shown = proc.ranFor;
            }
        }
    }
}
