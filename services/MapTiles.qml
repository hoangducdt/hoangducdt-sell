pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/maptile.js" as M
import "../lib/proc.js" as Proc

// 6.73.5: OpenStreetMap tiles for the map widgets, cached in ~/.cache/hoangducdt/tiles/z/x/y.png
// (lib/maptile.js). A tile already cached is only checked (`[ -s ]`), not fetched; one at a time.
//   states[z/x/y] = "queued" | "loading" | "done" | "failed"
Singleton {
    id: root

    readonly property string dir: Paths.cacheDir + "/tiles"
    property var states: ({})
    property var queue: []

    function pathOf(t: var): string { return M.tilePath(dir, t); }
    function stateOf(t: var): string { return states[M.tileKey(t)] ?? ""; }
    // the tiles a widget shows now: the ones not asked for yet are queued (failed ones again later)
    function need(tiles: var): void {
        let add = [];
        for (const t of tiles) {
            const s = states[M.tileKey(t)];
            if (!s || (s === "failed" && Date.now() - (failedAt[M.tileKey(t)] ?? 0) > 10 * 60000)) add.push(t);
        }
        if (!add.length) return;
        const st = Object.assign({}, states);
        for (const t of add) st[M.tileKey(t)] = "queued";
        states = st;
        queue = queue.concat(add);
        pump();
    }
    property var failedAt: ({})
    function mark(key: string, s: string): void { states = Object.assign({}, states, { [key]: s }); }
    function pump(): void {
        if (getter.running || !queue.length) return;
        const t = queue[0];
        queue = queue.slice(1);
        const argv = M.fetchArgv(dir, t);
        if (!argv) { mark(M.tileKey(t), "failed"); Qt.callLater(pump); return; }
        getter.key = M.tileKey(t);
        mark(getter.key, "loading");
        getter.command = Proc.guarded(argv);
        getter.running = true;
    }
    Process {
        id: getter
        property string key: ""
        onExited: code => {
            root.mark(getter.key, code === 0 ? "done" : "failed");
            if (code !== 0) root.failedAt = Object.assign({}, root.failedAt, { [getter.key]: Date.now() });
            Qt.callLater(root.pump);
        }
    }
}
