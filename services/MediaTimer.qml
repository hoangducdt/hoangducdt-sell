pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/mediatimer.js" as T

Singleton {
    id: root

    readonly property var presets: T.PRESETS
    property var plan: null
    property real left: 0
    property bool fading: false
    property var faded: []
    property int users: 0
    property bool loaded: false
    readonly property bool active: plan !== null
    readonly property var player: plan?.mode === "track" ? (Media.players.find(p => p.dbusName === plan.key) ?? null) : null

    function acquire(): void { users++; if (active) tick(); }
    function release(): void { users = Math.max(0, users - 1); }
    function info(p: var): var {
        return p ? { key: p.dbusName, track: String(p.uniqueId), playing: p.isPlaying, position: p.position, length: p.lengthSupported ? p.length : 0, rate: p.rate } : null;
    }
    function set(minutes: real): bool { return begin(T.plan(minutes, Date.now())); }
    function endOfTrack(): bool { return begin(T.trackPlan(info(Media.active))); }
    function begin(p: var): bool {
        if (!p) return false;
        restoreVolumes();
        plan = p;
        save();
        tick();
        return true;
    }
    function cancel(): void {
        end();
        restoreVolumes();
    }
    function end(): void {
        plan = null;
        left = 0;
        fading = false;
        timer.stop();
        save();
    }

    function tick(): void {
        if (!plan) return;
        const r = T.step(plan, Date.now(), info(player));
        left = r.left;
        if (r.fire) { fire(); return; }
        if (!r.plan) { cancel(); return; }
        plan = r.plan;
        if (r.fade) fadeTo(r.left);
        else if (fading) restoreVolumes();
        fading = r.fade;
        timer.interval = T.nextTick(r, users > 0, plan.mode);
        timer.restart();
    }
    function targets(): var {
        return plan?.mode === "track" ? (player ? [player] : []) : Media.players.filter(p => p.isPlaying);
    }
    function fadeTo(left: real): void {
        if (!fading) faded = targets().filter(p => p.isPlaying && p.canControl && p.volumeSupported && p.volume > 0).map(p => ({ key: p.dbusName, volume: p.volume }));
        for (const f of faded) {
            const p = Media.players.find(x => x.dbusName === f.key);
            if (p) p.volume = T.volumeAt(f.volume, left);
        }
    }
    function fire(): void {
        for (const p of targets()) Media.halt(p);
        end();
        later.restart();
    }
    function restoreVolumes(): void {
        later.stop();
        for (const f of faded) {
            const p = Media.players.find(x => x.dbusName === f.key);
            if (p) p.volume = f.volume;
        }
        faded = [];
    }
    Component.onDestruction: restoreVolumes()

    Timer { id: timer; onTriggered: root.tick() }
    Timer { id: later; interval: 800; onTriggered: root.restoreVolumes() }
    Connections {
        target: root.player
        function onPositionChanged(): void { if (!root.fading) again.restart(); }
        function onPlaybackStateChanged(): void { again.restart(); }
        function onPostTrackChanged(): void { again.restart(); }
    }
    Timer { id: again; interval: 20; onTriggered: root.tick() }

    function save(): void {
        if (loaded) file.setText(JSON.stringify(plan?.mode === "time" ? plan : {}) + "\n");
    }
    FileView {
        id: file
        path: Paths.stateDir + "/media-timer.json"
        printErrors: false
        atomicWrites: true
        onLoaded: {
            let d = null;
            try { d = JSON.parse(text()); } catch (e) { d = null; }
            root.loaded = true;
            if (root.plan) return;
            root.plan = T.restore(d, Date.now());
            root.tick();
        }
        onLoadFailed: root.loaded = true
    }
}
