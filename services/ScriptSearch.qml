pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/scriptprov.js" as S

// Launcher script providers (6.66.1, config launcher.scriptProviders — lib/scriptprov.js): the user's command
// runs with the term as $1 (debounced while typing; one at a time, the newest term next; stopped after 5 s).
// Runs only when asked; nothing in the background.
Singleton {
    id: root

    property var entry: null             // the provider (S.normalise entry) to run next
    property string term: ""
    property string shown: ""            // key (provider + command + term) the results belong to
    property var results: []             // [{ title, subtitle, value, icon }]
    property string error: ""            // the last stderr line / exit code when the command failed
    readonly property bool busy: proc.running || debounce.running
    readonly property int limit: 50

    function keyOf(e: var, t: string): string { return e ? e.mode + "\u0000" + e.command + "\u0000" + t : ""; }
    function query(e: var, t: string): void {
        const k = keyOf(e, t);
        if (k === keyOf(entry, term)) return;
        entry = e;
        term = t;
        if (!e) { debounce.stop(); results = []; error = ""; shown = ""; return; }
        debounce.restart();
    }
    // the same term again (the launcher opened again: what the script lists may have changed)
    function rerun(): void { if (entry) debounce.restart(); }
    // (no command of its own: the value copied — through Clipboard, never in wl-copy's argv, audit 10 R2#13)
    function run(e: var, value: string): void { const a = S.runArgv(e, value); if (a[0] === "wl-copy") Clipboard.copyText(value); else Quickshell.execDetached(a); }

    property bool pending: false
    function start(): void {
        if (proc.running) { pending = true; proc.running = false; return; }
        if (!entry) return;
        proc.ranFor = keyOf(entry, term);
        proc.command = S.argv(entry.command, term);
        proc.running = true;
        timeout.restart();
    }
    Timer { id: debounce; interval: 200; onTriggered: root.start() }
    Timer { id: timeout; interval: 5000; onTriggered: if (proc.running) { proc.timedOut = true; proc.running = false; } }
    Process {
        id: proc
        property string ranFor: ""
        property bool timedOut: false
        onRunningChanged: {
            if (running) { timedOut = false; return; }
            timeout.stop();
            if (root.pending) { root.pending = false; root.start(); }
        }
        stdout: StdioCollector { id: sout }
        stderr: StdioCollector { id: serr }
        // (the collected text is there by exited — as services/Ai.qml reads it)
        onExited: code => {
            if (ranFor !== root.keyOf(root.entry, root.term)) return;   // stale: a newer run follows
            root.results = S.parse(sout.text, root.limit);
            const last = serr.text.trim().split("\n").pop();
            root.error = timedOut ? "timeout" : code !== 0 ? (last || "exit " + code) : "";
            root.shown = ranFor;
        }
    }
}
