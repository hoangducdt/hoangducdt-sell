pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/bookmarks.js" as Bm
import "../lib/proc.js" as Proc

// 6.103: browser bookmarks for the launcher's "/bm" (lib/bookmarks.js): Firefox-like profiles (a copy of
// places.sqlite through sqlite3) and Chromium-like ones (their Bookmarks JSON). Read when the mode opens,
// again at most every 5 minutes; nothing in the background.
Singleton {
    id: root

    property var items: []               // [{ title, url, browser, folder }]
    property bool loaded: false
    property bool noSqlite: false        // Firefox profiles found, sqlite3 missing
    property real readAt: 0

    function ensure(): void {
        if (lister.running || (loaded && Date.now() - readAt < 300000)) return;
        lister.running = true;
    }
    function open(url: string): void { const a = Bm.openArgv(url); if (a) Quickshell.execDetached(a); }

    Process {
        id: lister
        command: Proc.run(["sh", "-c", Bm.LIST_SH])
        stdout: StdioCollector {
            onStreamFinished: {
                root.items = Bm.parse(text);
                root.noSqlite = /^@nosqlite$/m.test(text);
                root.loaded = true;
                root.readAt = Date.now();
            }
        }
    }
}
