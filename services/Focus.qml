pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/gamemode.js" as G

// Focus mode (5.54): Do not disturb + bar / dock tucked away (auto-hide while on, the user's config
// untouched) + a Pomodoro, one switch (system panel tile, launcher, IPC `focus toggle`). Ending the
// Pomodoro by hand ends focus (timer.focus.endWithPomodoro). What was there before is kept in
// ~/.local/state/hoangducdt/focus.json (empty = off), the same way as game mode (lib/gamemode.js):
// what the user changed meanwhile stays theirs, and when one of the two modes ends while the other is
// still on, the other takes over putting Do not disturb back (handOver).
Singleton {
    id: root

    property var state: null
    readonly property bool active: state !== null
    readonly property bool hidesBars: active && !!state.hideBars

    function apply(v: var): void {
        if (v.dnd !== undefined && v.dnd !== Notifs.dnd) Config.set("notifications.dnd", v.dnd);
    }
    // the other mode hands its state over (GameMode.stop → handOver)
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
        state = null;   // (before Countdown.stop(): its pomo change must not end focus a second time)
        store.setText("");   // (through the FileView: see GameMode.stop)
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
