pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/pkgsearch.js" as P

Singleton {
    id: root

    property string term: ""
    property string shown: ""
    property var results: []
    readonly property bool aur: Config.get("software.searchAur", true) === true
    readonly property bool busy: proc.running || debounce.running

    function query(t: string): void {
        t = t.trim();
        if (t === term) return;
        term = t;
        if (!P.validTerm(t)) { debounce.stop(); results = []; shown = t; return; }
        debounce.restart();
    }

    property bool pending: false
    function start(): void {
        if (proc.running) { pending = true; proc.running = false; return; }
        proc.ranFor = term;
        proc.command = P.argv(term, root.aur);
        proc.running = true;
    }
    Timer { id: debounce; interval: 450; onTriggered: root.start() }
    Process {
        id: proc
        property string ranFor: ""
        onRunningChanged: if (!running && root.pending) { root.pending = false; root.start(); }
        stdout: StdioCollector {
            onStreamFinished: {
                if (proc.ranFor !== root.term) return;
                root.results = P.merge(P.parse(text), proc.ranFor, 60);
                root.shown = proc.ranFor;
            }
        }
    }
}
