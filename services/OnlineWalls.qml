pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/onlinewall.js" as O
import "../lib/proc.js" as Proc

// 6.71: browse wallpapers on the web (lib/onlinewall.js: Bing, Wallhaven SFW, Wikimedia Commons) and
// download them into <first wallpaper folder>/online (or wallpaper.onlineDir), where the library finds
// them. Nothing is fetched until load() — opening the picker's online tab (6.71.1) or IPC.
Singleton {
    id: root

    property string source: "bing"
    property string query: ""
    property var items: []
    property var next: null          // Wallhaven's next page / Wikimedia's continue token; null: no more
    property bool busy: false
    property string error: ""
    readonly property string dir: {
        const own = String(Config.get("wallpaper.onlineDir", "") || "").replace(/^~(?=\/|$)/, Paths.home);
        return own || ((Wallpaper.dirs[0] ?? (Paths.home + "/Pictures/Wallpapers")) + "/online");
    }

    // a new list: source (bing | wallhaven | wikimedia), query (Wallhaven only)
    function load(src: string, q: string): void {
        if (O.SOURCES.indexOf(src) < 0) return;
        source = src;
        query = q ?? "";
        items = [];
        next = null;
        fetch({ query });
    }
    function more(): void {
        if (busy || next === null) return;
        fetch(source === "wikimedia" ? { cont: next } : { query, page: next });
    }
    function fetch(o: var): void {
        const url = O.requestUrl(source, o);
        if (!url) return;
        error = "";
        busy = true;
        const cmd = Proc.run(O.fetchArgv(url));
        // a run still going is stopped and its answer dropped; this one starts when it has exited
        if (lister.running) { lister.queued = cmd; lister.running = false; return; }
        lister.command = cmd;
        lister.running = true;
    }
    Process {
        id: lister
        property var queued: null
        // (running turns false only after exited: restarting from onExited would be ignored)
        onRunningChanged: if (!running && queued) { command = queued; queued = null; running = true; }
        stdout: StdioCollector {
            onStreamFinished: {
                if (lister.queued) return;   // a superseded run
                const r = O.parse(root.source, text);
                root.items = root.items.concat(r.items);
                root.next = r.next;
                root.busy = false;
                if (!r.items.length && !root.items.length) root.error = "empty";
            }
        }
        onExited: code => { if (code !== 0 && !lister.queued) { root.busy = false; root.error = "network"; } }
    }

    // ── downloads, one at a time: { name: "queued" | "loading" | "done" | "failed" } ──
    property var states: ({})
    property var queue: []           // [{ url, name, apply, screens }]
    function stateOf(item: var): string { return states[O.fileName(item)] ?? ""; }
    function pathOf(item: var): string { return dir + "/" + O.fileName(item); }
    // apply: make it the wallpaper once it is here, on `screens` (names; none = every screen)
    function download(item: var, apply: bool, screens: var): void {
        const name = O.fileName(item);
        if (!name || !O.allowed(item.full)) return;
        if (states[name] === "done") { if (apply) Wallpaper.set(dir + "/" + name, screens ?? []); return; }
        if (states[name] === "queued" || states[name] === "loading") return;
        mark(name, "queued");
        queue = queue.concat([{ url: item.full, name, apply, screens: screens ?? [] }]);
        pump();
    }
    function mark(name: string, st: string): void { states = Object.assign({}, states, { [name]: st }); }
    function pump(): void {
        if (getter.running || !queue.length) return;
        const j = queue[0];
        queue = queue.slice(1);
        getter.job = j;
        mark(j.name, "loading");
        getter.command = Proc.guarded(O.downloadArgv(j.url, dir, j.name));
        getter.running = true;
    }
    Process {
        id: getter
        property var job: null
        onExited: code => {
            const j = getter.job;
            root.mark(j.name, code === 0 ? "done" : "failed");
            if (code === 0) {
                Wallpaper.refresh();
                if (j.apply) Wallpaper.set(root.dir + "/" + j.name, j.screens);
            }
            root.pump();
        }
    }
}
