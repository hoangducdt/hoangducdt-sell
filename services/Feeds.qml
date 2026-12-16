pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/rss.js" as R
import "../lib/proc.js" as Proc

// 6.73.3: RSS / Atom feeds for the feed widgets (lib/rss.js). A feed is fetched only while a widget
// showing it runs (acquire / release by URL), then every 30 min; one curl at a time.
//   feeds[url] = { title, items: [{ title, link, date }], at, error: "" | "network" | "format" }
Singleton {
    id: root

    property var feeds: ({})
    property var users: ({})          // url → widgets holding it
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
        // the answer is read once both the output has closed and the exit code is in (either may come first)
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
        // a failed refresh keeps what was shown, marked; tried again at the next interval
        else store(u, { title: old?.title ?? "", items: old?.items ?? [], at: Date.now(), error: fetcher.code === 0 ? "format" : "network" });
        fetcher.url = "";
        Qt.callLater(pump);
    }
    Timer {
        interval: 60000
        repeat: true
        running: Object.keys(root.users).length > 0
        onTriggered: { for (const u of Object.keys(root.users)) root.refreshIfStale(u); }
    }
}
