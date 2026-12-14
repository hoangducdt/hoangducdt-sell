pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/filesearch.js" as F

// Launcher "@" mode (5.80): files and folders anywhere in home by name (plocate, else fd — lib/filesearch.js).
// Runs only when asked (query, debounced while typing); nothing in the background.
Singleton {
    id: root

    property string term: ""             // what to search next
    property string shown: ""            // the term `results` belong to
    property var results: []             // [{ path, name, dir }]
    property bool missing: false         // neither plocate nor fd is installed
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

    // one search at a time; a term typed meanwhile runs right after (the newest only)
    property bool pending: false
    function start(): void {
        // (a search still running is for an older term: stopped, the newest one runs once it ends)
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
                if (proc.ranFor !== root.term) return;      // stale: a newer search follows
                const r = F.parse(text, Paths.home, proc.ranFor, root.limit);
                root.missing = r === null;
                root.results = r ?? [];
                root.shown = proc.ranFor;
            }
        }
    }
}
