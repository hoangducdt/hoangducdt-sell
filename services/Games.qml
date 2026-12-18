pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/games.js" as G
import "../lib/proc.js" as Proc

// 6.150: the launcher's "/game" (lib/games.js): the games installed through Steam, Heroic and Lutris, read
// from their own files when the mode opens (again at most every minute); nothing in the background.
Singleton {
    id: root

    property var list: []                // [{ key, source, id, title, cover, minutes, last, runner }]
    property bool loaded: false
    property real readAt: 0

    function ensure(): void {
        if (lister.running || (loaded && Date.now() - readAt < 60000)) return;
        lister.running = true;
    }
    function launch(g: var): void {
        const a = G.launchArgv(g);
        // through LoginEnv: Steam started by this launch carries SELL_FPS (layerMode all) to its games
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
