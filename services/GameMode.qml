pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower as UP
import qs.config
import "../lib/gamemode.js" as G

// Game mode, turned on by hand (system panel tile, launcher, IPC `gamemode toggle`) or by the auto
// rule (5.55, gameMode.auto: the focused window fullscreen, or a window of a listed app open — niri's
// event stream only, settled for 3 s; it turns off only what it turned on, and not again after the
// user turned it off until the game is gone — lib/gamemode.js autoStep): Do not disturb,
// keep the screen on, the performance power profile, niri's animations off (NiriConf writes them
// into sell-layout.kdl while `active`). What was there before is kept in
// ~/.local/state/hoangducdt/gamemode.json (empty = off): a shell restarted mid-game is still in game mode and
// turning it off puts things back (lib/gamemode.js; what the user changed meanwhile stays; focus mode
// still on → it takes over putting Do not disturb back, 5.54).
Singleton {
    id: root

    property var state: null
    readonly property bool active: state !== null

    readonly property var autoCfg: G.autoSettings(Config.get("gameMode", ({})))
    readonly property bool autoWant: autoCfg.mode !== "off"
        && G.autoWanted({ fullscreen: Niri.fullscreen, appIds: autoCfg.mode === "apps" ? (Niri.windows ?? []).map(w => w.app_id) : [] }, autoCfg)
    property bool suppressed: false
    onAutoWantChanged: settle.restart()
    Timer { id: settle; interval: 3000; onTriggered: root.autoTick() }
    function autoTick(): void {
        const r = G.autoStep({ want: autoWant, active: active, auto: !!state?.auto, suppressed: suppressed });
        suppressed = r.suppressed;
        if (r.action === "start") begin(true);
        else if (r.action === "stop") stop();
    }

    function current(): var { return { dnd: Notifs.dnd, caffeine: Idle.caffeine, profile: PowerProfile.current }; }
    function apply(v: var): void {
        if (v.dnd !== undefined && v.dnd !== Notifs.dnd) Config.set("notifications.dnd", v.dnd);
        if (v.caffeine !== undefined) Idle.setCaffeine(v.caffeine, 0);
        if (v.profile && v.profile !== PowerProfile.current) PowerProfile.set(v.profile);
    }
    // focus mode hands its state over when it ends while game mode is on (Focus.stop → handOver)
    function adopt(s: var): void {
        state = s;
        store.setText(G.serialize(s));
    }
    // by hand: turned off while the auto rule still wants it → stays off until the game is gone
    function toggle(): void {
        if (active && autoWant) suppressed = true;
        active ? stop() : start();
    }
    function start(): void { begin(false); }
    function begin(auto: bool): void {
        if (active) return;
        const s = G.enter(current(), { performance: PowerProfile.available && UP.PowerProfiles.hasPerformanceProfile, auto: auto });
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
            if (s.applied.caffeine) Idle.setCaffeine(true, 0);
            if (s.auto) settle.restart();   // (turned on by the auto rule: off again if the game is gone)
        }
    }
}
