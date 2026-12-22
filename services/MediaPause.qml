pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/mediapause.js" as P

Singleton {
    id: root

    readonly property bool on: Config.get("media.pauseOnLock", false) === true
    property var st: P.START

    function event(ev: string): void {
        const players = Media.players;
        const r = P.step(st, ev, players.map(p => ({ key: p.dbusName, playing: p.isPlaying })), { pause: on, resume: Config.get("media.resumeOnUnlock", false) === true });
        st = r.st;
        for (const p of players) {
            if (r.pause.indexOf(p.dbusName) >= 0) Media.halt(p);
            if (r.resume.indexOf(p.dbusName) >= 0 && p.canPlay) p.play();
        }
    }

    Connections {
        target: ShellState
        function onLockedChanged(): void { root.event(ShellState.locked ? "lock" : "unlock"); }
    }
    Connections {
        target: Media
        enabled: root.st.list.length > 0
        function onPlayerInfoChanged(): void { root.event("players"); }
    }
}
