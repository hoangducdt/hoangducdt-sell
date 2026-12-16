pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/mux.js" as MuxL
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

// 6.110: tmux / zellij sessions for the launcher's "/tmux" (lib/mux.js): attach in the terminal, new,
// rename, kill. Read when the mode opens (again at most every 5 s) and after a change; nothing in
// the background.
Singleton {
    id: root

    property var tools: []               // ["tmux", "zellij"] — the ones installed
    property var sessions: []            // [{ tool, name, windows, attached, exited, info, activity }]
    property bool loaded: false
    property real readAt: 0

    function ensure(): void {
        if (lister.running || (loaded && Date.now() - readAt < 5000)) return;
        lister.running = true;
    }
    function refresh(): void {
        if (lister.running) again = true;
        else lister.running = true;
    }
    property bool again: false
    function _term(argv: var): void {
        if (argv) Quickshell.execDetached(L.terminalArgv(Config.terminal(), argv));
    }
    function attach(s: var): void { _term(MuxL.attachArgv(s)); }
    function create(tool: string, name: string): void { _term(MuxL.newArgv(tool, name)); }
    function _change(argv: var): void {
        if (!argv) return;
        Quickshell.execDetached(argv);
        later.restart();
    }
    function rename(s: var, to: string): void { _change(MuxL.renameArgv(s, to)); }
    function kill(s: var): void { _change(MuxL.killArgv(s)); }
    Timer { id: later; interval: 600; onTriggered: root.refresh() }

    Process {
        id: lister
        command: ["sh", "-c", MuxL.LIST_SH]
        stdout: StdioCollector {
            onStreamFinished: {
                const r = MuxL.parse(text);
                root.tools = r.tools;
                root.sessions = r.sessions;
                root.loaded = true;
                root.readAt = Date.now();
            }
        }
        onExited: if (root.again) { root.again = false; running = true; }
    }
}
