pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/dmenu.js" as D

// dmenu mode (6.12): scripts/dmenu.sh → IPC `launcher dmenu <folder> <prompt>` → the launcher lists
// the folder's `in`; the choice (or "" for Esc) goes back through its FIFO `out` (lib/dmenu.js).
Singleton {
    id: root

    property string dir: ""
    property string prompt: ""
    property var items: []
    readonly property bool active: dir !== ""

    function start(folder: string, title: string): void {
        if (!D.validDir(folder, Paths.runtimeDir)) return;
        if (active) answer("");                // an older request still waiting: cancel it
        prompt = title;
        items = [];
        list.path = "";
        list.path = folder + "/in";
        dir = folder;
        ShellState.openLauncher("");
    }
    function answer(choice: string): void {
        if (!active) return;
        Quickshell.execDetached(D.answerArgv(dir, choice));
        dir = "";
        items = [];
        list.path = "";
    }

    // the shell reloading / quitting while a script waits: answered "" (cancelled) at once (audit 10 R1#10)
    Component.onDestruction: answer("")

    FileView {
        id: list
        printErrors: false
        onLoaded: root.items = D.items(text())
    }
}
