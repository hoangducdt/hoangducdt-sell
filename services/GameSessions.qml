pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/gamesession.js" as S
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property bool enabled: Config.get("gameSessions.enabled", true)
    readonly property bool notify: Config.get("gameSessions.notify", true)
    readonly property int minMinutes: Config.get("gameSessions.minMinutes", 2)
    property var sessions: ({})
    property bool live: false
    property var history: ({})
    property bool loaded: false

    function feed(exe: string, fts: var): void {
        if (!enabled || !exe) return;
        const now = Date.now();
        const s = sessions[exe] || (sessions[exe] = S.start(exe, now));
        S.frames(s, fts, now);
        if (!live) live = true;
    }
    function finish(exe: string): void {
        const sum = S.summary(sessions[exe]);
        delete sessions[exe];
        if (!S.worth(sum, minMinutes * 60000)) return;
        if (loaded) { history = S.remember(history, sum); store.setText(JSON.stringify(history) + "\n"); }
        if (notify) {
            const t = S.text(sum, s => I18n.tr(s));
            Quickshell.execDetached(Proc.notifyArgv(t.title, t.body, { icon: "input-gaming" }));
        }
    }
    function forget(exe: string): void {
        const h = Object.assign({}, history);
        delete h[exe];
        history = h;
        store.setText(JSON.stringify(h) + "\n");
    }

    property int held: 0
    onLiveChanged: {
        if (live && !held) held = SysInfo.acquireEvery(["cpu", "temp", "gpu", "power"], 2000);
        else if (!live && held) { SysInfo.release(held); held = 0; }
    }
    Timer {
        interval: 2000; repeat: true
        running: root.live
        onTriggered: {
            const hw = GameHud.hw;
            for (const k of Object.keys(root.sessions)) S.hw(root.sessions[k], hw);
            for (const k of S.ended(root.sessions, Date.now(), 5000)) root.finish(k);
            if (!Object.keys(root.sessions).length) root.live = false;
        }
    }

    FileView {
        id: store
        path: Paths.stateDir + "/game-sessions.json"
        printErrors: false
        atomicWrites: true
        onLoaded: { root.history = S.parseHistory(text()); root.loaded = true; }
        onLoadFailed: err => { if (err === FileViewError.FileNotFound) root.loaded = true; }
    }
}
