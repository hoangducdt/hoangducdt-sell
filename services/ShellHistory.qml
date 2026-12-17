pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/shellhist.js" as H

// 6.126: fish / bash / zsh history for the launcher's "/hist" (lib/shellhist.js). Read when the mode opens
// (again at most every 5 s), dropped when the launcher closes — history can hold secrets typed on a command
// line; nothing in the background.
Singleton {
    id: root

    property var entries: []             // [{ cmd, when, shell }] newest first
    property bool loaded: false
    property real readAt: 0

    function ensure(): void {
        if (lister.running || (loaded && Date.now() - readAt < 5000)) return;
        lister.running = true;
    }
    function drop(): void { entries = []; loaded = false; }
    function copy(cmd: string): void { Quickshell.execDetached(["wl-copy", "--", cmd]); }

    Process {
        id: lister
        command: ["sh", "-c", H.LIST_SH]
        stdout: StdioCollector {
            onStreamFinished: {
                root.entries = H.parse(text);
                root.loaded = true;
                root.readAt = Date.now();
            }
        }
    }
}
