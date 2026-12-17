pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/gamesession.js" as S
import "../lib/proc.js" as Proc

// 6.148: the report after a play session (docs/6.148-session-report.md). Every frame batch the Game HUD's
// layer sends (GameHud.ingest) counts towards the game's session, whether the HUD shows or not; while
// one is going, the hardware is read every 2 s. A game silent for 5 s has ended: long enough → a
// notification with its numbers, and a line in ~/.local/state/hoangducdt/game-sessions.json.
Singleton {
    id: root

    readonly property bool enabled: Config.get("gameSessions.enabled", true)
    readonly property bool notify: Config.get("gameSessions.notify", true)
    readonly property int minMinutes: Config.get("gameSessions.minMinutes", 2)
    property var sessions: ({})        // exe → lib/gamesession.js session (updated in place)
    property bool live: false
    property var history: ({})         // lib/gamesession.js remember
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

    // the hardware every 2 s and the end of a session, only while one is going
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
        // no file yet: start empty (a file that cannot be read is never written over: loaded stays false)
        onLoadFailed: err => { if (err === FileViewError.FileNotFound) root.loaded = true; }
    }
}
