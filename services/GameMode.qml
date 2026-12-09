pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower as UP
import qs.config
import "../lib/gamemode.js" as G

// Game mode, turned on by hand (system panel tile, launcher, IPC `gamemode toggle`): Do not disturb,
// keep the screen on, the performance power profile, niri's animations off (NiriConf writes them
// into sell-layout.kdl while `active`). What was there before is kept in
// ~/.local/state/hoangducdt/gamemode.json (empty = off): a shell restarted mid-game is still in game mode and
// turning it off puts things back (lib/gamemode.js; what the user changed meanwhile stays; focus mode
// still on → it takes over putting Do not disturb back, 5.54).
Singleton {
    id: root

    property var state: null
    readonly property bool active: state !== null

    function current(): var { return { dnd: Notifs.dnd, caffeine: Idle.caffeine, profile: PowerProfile.current }; }
    function apply(v: var): void {
        if (v.dnd !== undefined && v.dnd !== Notifs.dnd) Config.set("notifications.dnd", v.dnd);
        if (v.caffeine !== undefined) Idle.caffeine = v.caffeine;
        if (v.profile && v.profile !== PowerProfile.current) PowerProfile.set(v.profile);
    }
    // focus mode hands its state over when it ends while game mode is on (Focus.stop → handOver)
    function adopt(s: var): void {
        state = s;
        store.setText(G.serialize(s));
    }
    function toggle(): void { active ? stop() : start(); }
    function start(): void {
        if (active) return;
        const s = G.enter(current(), { performance: PowerProfile.available && UP.PowerProfiles.hasPerformanceProfile });
        apply(s.applied);
        state = s;
        store.setText(G.serialize(s));
    }
    function stop(): void {
        if (!active) return;
        // (focus mode on too: Do not disturb stays, focus mode puts it back when it ends — 5.54)
        const h = G.handOver(state, Focus.state, current());
        apply(h.restore);
        if (h.other) Focus.adopt(h.other);
        state = null;
        // emptied through the FileView itself (an empty file = not in game mode): removing it from
        // outside left the FileView holding the old text, and the next identical setText() was
        // skipped — the state never reached the disk
        store.setText("");
    }

    FileView {
        id: store
        path: Paths.stateDir + "/gamemode.json"
        printErrors: false
        atomicWrites: true
        onLoaded: {
            const s = G.parse(text());
            if (!s) return;
            root.state = s;
            // the caffeine flag lives in memory only: on again after a restart mid-game
            if (s.applied.caffeine) Idle.caffeine = true;
        }
    }
}
