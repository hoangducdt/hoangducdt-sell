pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io

// The scratch notes (~/.local/state/hoangducdt/notes.md), one source for every editor (Quick
// Actions, the desktop widget): edits are saved together (600 ms, atomic), a change made in one
// editor — or in the file — reaches the others instead of being overwritten by them.
Singleton {
    id: root

    property string text: ""
    property bool loaded: false

    function set(t: string): void {
        if (t === text) return;
        text = t;
        save.restart();
    }

    FileView {
        id: file
        path: Paths.stateDir + "/notes.md"
        printErrors: false
        atomicWrites: true
        watchChanges: true
        onFileChanged: reload()
        // (a pending save of ours wins over the file read back)
        onLoaded: { if (!save.running) root.text = text(); root.loaded = true; }
        onLoadFailed: root.loaded = true
    }
    // (never before the file was read: typing in the first instant must not replace the notes)
    Timer { id: save; interval: 600; onTriggered: root.loaded ? file.setText(root.text) : restart() }
    Component.onDestruction: if (save.running) file.setText(root.text)
}
