import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/audiometer.js" as M
import "../lib/proc.js" as Proc

Process {
    id: root
    property string wanted: ""
    property string following: ""
    property int failures: 0
    property real since: 0
    signal cleared()
    signal level(string key, real value)

    function follow(): void {
        if (running) {
            if (following !== wanted) { following = ""; running = false; }
            return;
        }
        cleared();
        if (!wanted) return;
        following = wanted;
        command = Proc.guarded(M.meterArgv(Quickshell.shellDir + "/scripts/audio-meter.py", wanted.split("\n")));
        since = Date.now();
        running = true;
    }
    onWantedChanged: { failures = 0; Qt.callLater(follow); }
    onExited: {
        cleared();
        if (wanted !== following) Qt.callLater(follow);
        else if (wanted) {
            const r = Proc.restartPlan({ fails: failures, since }, Date.now(), { base: 2000, cap: 30000, max: 6 });
            failures = r.fails;
            if (r.delay >= 0) { again.interval = r.delay; again.restart(); }
        }
    }
    Component.onCompleted: Qt.callLater(follow)
    stdout: SplitParser { onRead: line => { const l = M.parseLine(line); if (l) root.level(l.key, l.level); } }
    readonly property Timer again: Timer { interval: 2000; onTriggered: root.follow() }
}
