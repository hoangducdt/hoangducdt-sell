pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/run.js" as R
import "../lib/launcher.js" as L

Singleton {
    id: root

    readonly property bool keep: Config.get("launcher.runHistory", true) === true
    property var history: []
    onKeepChanged: if (!keep && history.length) _save([])

    function run(cmd: string, inTerminal: bool): void {
        const a = inTerminal ? R.holdArgv(cmd) : R.runArgv(cmd);
        if (!a) return;
        LoginEnv.launch({ command: inTerminal ? L.terminalArgv(Config.terminal(), a) : a, workingDirectory: Quickshell.env("HOME") });
        if (keep) _save(R.remember(history, cmd));
    }
    function forget(cmd: string): void { _save(R.forget(history, cmd)); }
    function _save(l: var): void {
        history = l;
        store.setText(JSON.stringify(l));
    }

    FileView {
        id: store
        path: Paths.stateDir + "/run-history.json"
        printErrors: false
        atomicWrites: true
        onLoaded: root.history = root.keep ? R.parseHistory(text()) : []
    }
}
