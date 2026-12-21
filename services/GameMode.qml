pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower as UP
import qs.config
import "../lib/gamemode.js" as G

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
    function adopt(s: var): void {
        state = s;
        store.setText(G.serialize(s));
    }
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
        const h = G.handOver(state, Focus.state, current());
        apply(h.restore);
        if (h.other) Focus.adopt(h.other);
        state = null;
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
            if (s.applied.caffeine) Idle.setCaffeine(true, 0);
            if (s.auto) settle.restart();
        }
    }
}
