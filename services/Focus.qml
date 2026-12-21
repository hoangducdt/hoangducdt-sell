pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/gamemode.js" as G

Singleton {
    id: root

    property var state: null
    readonly property bool active: state !== null
    readonly property bool hidesBars: active && !!state.hideBars

    function apply(v: var): void {
        if (v.dnd !== undefined && v.dnd !== Notifs.dnd) Config.set("notifications.dnd", v.dnd);
    }
    function adopt(s: var): void {
        state = s;
        store.setText(G.serialize(s));
    }
    function toggle(): void { active ? stop() : start(); }
    function start(): void {
        if (active) return;
        const s = G.focusEnter({ dnd: Notifs.dnd }, Config.get("timer.focus", ({})));
        apply(s.applied);
        adopt(s);
        if (s.pomodoro && !Countdown.pomo) Countdown.startPomodoro();
    }
    function stop(): void {
        if (!active) return;
        const s = state;
        const h = G.handOver(s, GameMode.state, { dnd: Notifs.dnd });
        apply(h.restore);
        if (h.other) GameMode.adopt(h.other);
        state = null;
        store.setText("");
        if (s.pomodoro && Countdown.pomo) Countdown.stop();
    }

    Connections {
        target: Countdown
        function onPomoChanged(): void {
            if (root.active && root.state.pomodoro && root.state.endWithPomodoro && !Countdown.pomo) root.stop();
        }
    }

    FileView {
        id: store
        path: Paths.stateDir + "/focus.json"
        printErrors: false
        atomicWrites: true
        onLoaded: root.state = G.focusParse(text())
    }
}
