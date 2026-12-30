pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/winsession.js" as W
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string file: Paths.stateDir + "/session.json"
    readonly property bool autoSave: Config.get("winSession.autoSave", false) === true
    readonly property bool autoRestore: Config.get("winSession.autoRestore", false) === true
    property var saved: null
    property var pending: []
    property var seen: ({})
    property var moveQueue: []
    property var after: null

    FileView {
        id: store
        path: root.file
        printErrors: false
        watchChanges: true
        onFileChanged: reload()
        onLoaded: root.saved = W.parse(text())
        onLoadFailed: root.saved = null
    }

    function save(): void { saveThen(null); }
    function saveThen(argv: var): void {
        if (writer.running) { if (argv) after = argv; return; }
        after = argv;
        writer.command = ["sh", "-c", 'mkdir -p "${1%/*}" && printf "%s" "$2" > "$1.tmp" && mv -f "$1.tmp" "$1"', "sh", file,
                          JSON.stringify(W.snapshot(Niri.windows, Niri.workspaces, Date.now()))];
        writer.running = true;
    }
    Process {
        id: writer
        onExited: { if (root.after) Quickshell.execDetached(root.after); root.after = null; store.reload(); }
    }

    function restore(): void {
        if (!saved) return;
        const now = Date.now(), s = {};
        for (const w of Niri.windows ?? []) s[w.id] = true;
        seen = s;
        const todo = W.plan(saved.windows, Niri.windows ?? []);
        const p = [];
        for (const w of todo) {
            const e = DesktopEntries.byId(w.app) ?? DesktopEntries.heuristicLookup(w.app);
            if (!e) continue;
            Apps.exec(e, null);
            p.push(Object.assign({ since: now }, w));
        }
        pending = p;
    }
    Connections {
        target: Niri
        enabled: root.pending.length > 0
        function onWindowsChanged(): void {
            const now = Date.now(), s = Object.assign({}, root.seen);
            let p = root.pending, q = root.moveQueue;
            for (const w of Niri.windows ?? []) {
                if (s[w.id]) continue;
                s[w.id] = true;
                const r = W.assign(p, w, now);
                p = r.pending;
                if (r.target) q = q.concat(W.moveArgvs(w.id, r.target, (Niri.workspaces ?? []).find(x => x.id === w.workspace_id)?.output ?? ""));
            }
            root.seen = s; root.pending = p; root.moveQueue = q;
            root.nextMove();
        }
    }
    function nextMove(): void {
        if (mover.running || moveQueue.length === 0) return;
        mover.command = Proc.run(moveQueue[0]);
        moveQueue = moveQueue.slice(1);
        mover.running = true;
    }
    Process { id: mover; onExited: root.nextMove() }

    Timer {
        interval: 4000
        running: root.autoRestore && root.saved !== null && !root.tried
        onTriggered: { root.tried = true; if ((Niri.windows ?? []).filter(w => !/^org\.quickshell/.test(w.app_id ?? "")).length === 0) root.restore(); }
    }
    property bool tried: false
}
