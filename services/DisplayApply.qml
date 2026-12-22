pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

Singleton {
    id: root
    readonly property int seconds: 15
    property int left: 0
    property var pending: null
    property bool resave: false
    readonly property string text: kdl.text()

    function start(cmds: var, undo: var, text: string, risky: bool): void {
        DisplayProfiles.run(cmds);
        if (risky) { pending = ({ undo: pending ? pending.undo.concat(undo) : undo, text }); left = seconds; settle.restart(); }
        else _write(text);
    }
    function keep(): void {
        if (!pending) return;
        const t = pending.text;
        pending = null;
        _write(t);
    }
    function revert(): void {
        if (!pending) return;
        const u = pending.undo;
        pending = null;
        DisplayProfiles.run(u);
        settle.restart();
    }
    function _write(text: string): void {
        kdl.setText(text);
        resave = DisplayProfiles.saved;
        settle.restart();
    }

    FileView { id: kdl; path: Paths.configHome + "/niri/sell-outputs.kdl"; printErrors: false; atomicWrites: true; blockLoading: true }
    Timer { interval: 1000; repeat: true; running: root.pending !== null; onTriggered: if (--root.left <= 0) root.revert() }
    Timer {
        id: settle; interval: 800
        onTriggered: {
            if (root.resave) DisplayProfiles.save(); else DisplayProfiles.refresh();
            root.resave = false;
        }
    }
}
