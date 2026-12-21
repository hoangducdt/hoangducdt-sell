pragma Singleton
import QtQuick
import Quickshell
import "../lib/stopwatch.js" as S

Singleton {
    id: root

    property var state: S.initial()
    property real now: Date.now()
    readonly property real elapsed: S.elapsed(state, now)
    function toggle(): void { now = Date.now(); state = state.running ? S.pause(state, now) : S.start(state, now); }
    function lap(): void { now = Date.now(); state = S.lap(state, now); }
    function reset(): void { state = S.reset(); }
    function fmt(ms: real): string { return S.fmt(ms); }

    Timer {
        interval: 50
        repeat: true
        running: root.state.running && (ShellState.openPanel === "quickactions" || GameHud.deskOpen)
        onTriggered: root.now = Date.now()
    }
}
