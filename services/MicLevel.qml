pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/audiometer.js" as M
import "../lib/proc.js" as Proc

Singleton {
    id: root
    property int users: 0
    property var history: M.EMPTY
    property var latest: ({})

    Process {
        id: meter
        property string following: ""
        readonly property string wanted: root.users > 0 ? (Privacy.usage?.micSources ?? []).filter(m => !m.muted).map(m => "s:" + m.name).join("\n") : ""
        function follow(): void {
            if (running) { if (following !== wanted) running = false; return; }
            root.latest = {};
            root.history = M.EMPTY;
            if (!wanted) return;
            following = wanted;
            command = Proc.guarded(M.meterArgv(Quickshell.shellDir + "/scripts/audio-meter.py", wanted.split("\n")));
            running = true;
        }
        onWantedChanged: Qt.callLater(follow)
        onExited: if (wanted !== following) Qt.callLater(follow)
        Component.onCompleted: Qt.callLater(follow)
        stdout: SplitParser { onRead: line => { const l = M.parseLine(line); if (l) root.latest[l.key] = l.level; } }
    }
    Timer {
        interval: 100
        running: meter.running
        repeat: true
        onTriggered: root.history = M.pushLevel(root.history, Math.max(0, ...Object.values(root.latest)))
    }
}
