pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/games.js" as G
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var list: []
    readonly property var entries: list.map(G.entry)
    property bool loaded: false
    property real readAt: 0

    function ensure(): void {
        if (lister.running || (loaded && Date.now() - readAt < 60000)) return;
        lister.running = true;
    }
    function find(id: string): var { return G.find(entries, id); }
    function launch(g: var): void {
        const a = G.launchArgv(g);
        if (a) LoginEnv.launch({ command: a, workingDirectory: Quickshell.env("HOME") });
    }

    Process {
        id: lister
        command: Proc.run(G.listArgv())
        stdout: StdioCollector {
            onStreamFinished: {
                root.list = G.parse(text);
                root.loaded = true;
                root.readAt = Date.now();
            }
        }
    }
}
