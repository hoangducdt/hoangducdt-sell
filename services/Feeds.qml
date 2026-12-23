pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/rss.js" as R
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var feeds: ({})
    property var users: ({})
    property var queue: []
    readonly property real intervalMs: 30 * 60000

    function acquire(url: string): void {
        if (!R.validUrl(url)) return;
        users = Object.assign({}, users, { [url]: (users[url] ?? 0) + 1 });
        if (users[url] === 1) refreshIfStale(url);
    }
    function release(url: string): void {
        if (!users[url]) return;
        const u = Object.assign({}, users);
        if (--u[url] <= 0) delete u[url];
        users = u;
    }
    function refreshIfStale(url: string): void {
        const f = feeds[url];
        if (!f || Date.now() - (f.at ?? 0) > intervalMs) refresh(url);
    }
    function refresh(url: string): void {
        if (!R.validUrl(url) || queue.indexOf(url) >= 0 || fetcher.url === url) return;
        queue = queue.concat([url]);
        pump();
    }
    function pump(): void {
        if (fetcher.running || !queue.length) return;
        fetcher.url = queue[0];
        queue = queue.slice(1);
        fetcher.command = Proc.guarded(Proc.run(R.feedArgv(fetcher.url)));
        fetcher.running = true;
    }
    function store(url: string, f: var): void { feeds = Object.assign({}, feeds, { [url]: f }); }

    Process {
        id: fetcher
        property string url: ""
        property string got: ""
        property int code: -1
        property int ends: 0
        onRunningChanged: if (running) { got = ""; code = -1; ends = 0; }
        stdout: StdioCollector { onStreamFinished: { fetcher.got = text; if (++fetcher.ends === 2) root.done(); } }
        onExited: c => { fetcher.code = c; if (++fetcher.ends === 2) root.done(); }
    }
    function done(): void {
        const u = fetcher.url, old = feeds[u];
        const f = fetcher.code === 0 ? R.parse(fetcher.got) : null;
        if (f) store(u, { title: f.title, items: f.items, at: Date.now(), error: "" });
        else store(u, { title: old?.title ?? "", items: old?.items ?? [], at: Date.now(), error: fetcher.code === 0 ? "format" : "network" });
        fetcher.url = "";
        if (Object.keys(users).some(k => feeds[k]?.error === "network")) retry.failed(); else retry.succeeded();
        Qt.callLater(pump);
    }
    RetryLater { id: retry; active: Object.keys(root.users).length > 0; onDue: { for (const u of Object.keys(root.users)) if (root.feeds[u]?.error === "network") root.refresh(u); } }
    Timer {
        interval: 60000
        repeat: true
        running: Object.keys(root.users).length > 0
        onTriggered: { for (const u of Object.keys(root.users)) root.refreshIfStale(u); }
    }
}
