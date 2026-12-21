pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/shellhist.js" as H

Singleton {
    id: root

    property var entries: []
    property bool loaded: false
    property real readAt: 0

    function ensure(): void {
        if (lister.running || (loaded && Date.now() - readAt < 5000)) return;
        lister.running = true;
    }
    function drop(): void { entries = []; loaded = false; }
    function copy(cmd: string): void { Clipboard.copyText(cmd); }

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
