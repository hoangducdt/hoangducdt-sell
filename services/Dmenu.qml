pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/dmenu.js" as D

Singleton {
    id: root

    property string dir: ""
    property string prompt: ""
    property var items: []
    readonly property bool active: dir !== ""

    function start(folder: string, title: string): void {
        if (!D.validDir(folder, Paths.runtimeDir)) return;
        if (active) answer("");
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

    Component.onDestruction: answer("")

    FileView {
        id: list
        printErrors: false
        onLoaded: root.items = D.items(text())
    }
}
