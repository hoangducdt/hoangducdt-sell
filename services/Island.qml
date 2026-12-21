pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/island.js" as Isl

Singleton {
    id: root

    readonly property bool islandOn: Quickshell.screens.some(s => Config.forScreen("bar", s.name, "island", "off") !== "off")
    readonly property bool wanted: islandOn && Config.get("bar.islandActivity", true)
    property var st: Isl.empty()
    readonly property var current: st.cur
    readonly property real bornAt: Date.now()

    onWantedChanged: if (!wanted) { st = Isl.empty(); timer.stop(); }
    function add(item: var): void {
        if (!wanted || !item || Date.now() - bornAt < 3000) return;
        st = Isl.push(st, item, Date.now());
        tick();
    }
    function tick(): void {
        st = Isl.step(st, Date.now());
        if (st.cur) { timer.interval = Math.max(50, st.until - Date.now()); timer.restart(); }
    }
    function dismiss(): void { st = Isl.step({ cur: st.cur, until: 0, queue: st.queue }, Date.now()); if (st.cur) tick(); }
    Timer { id: timer; onTriggered: root.tick() }
    property string lastTrack: ""
    Timer {
        id: trackLater
        interval: 600
        onTriggered: {
            const p = Media.active;
            if (!p || !p.isPlaying || Media.trackKey === root.lastTrack) return;
            root.lastTrack = Media.trackKey;
            root.add(Isl.trackItem(p.trackTitle, p.trackArtist, p.identity));
        }
    }

    Connections {
        target: Notifs
        function onShown(snap: var): void { root.add(Isl.notifItem(snap.id, snap.appName, snap.summary, snap.body, snap.appIcon)); }
    }
    Connections {
        target: Media
        function onTrackKeyChanged(): void { trackLater.restart(); }
    }
    Connections {
        target: Recorder
        function onRecordingChanged(): void { root.add(Isl.recordItem(Recorder.recording)); }
    }
    Connections {
        target: Battery
        function onChargingChanged(): void { if (Battery.present) root.add(Isl.chargeItem(Battery.charging, Battery.level * 100)); }
    }
}
