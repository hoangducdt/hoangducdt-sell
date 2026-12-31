pragma Singleton
import QtQuick
import Quickshell
import qs.components
import "../lib/audiometer.js" as M

Singleton {
    id: root
    property int users: 0
    property var history: M.EMPTY
    property var latest: ({})

    LevelMeter {
        id: meter
        wanted: root.users > 0 && !Idle.screensOff && !ShellState.locked ? (Privacy.usage?.micSources ?? []).filter(m => !m.muted).map(m => "s:" + m.name).join("\n") : ""
        onCleared: { root.latest = {}; root.history = M.EMPTY; }
        onLevel: (key, value) => root.latest[key] = value
    }
    Timer {
        interval: 100
        running: meter.running
        repeat: true
        onTriggered: root.history = M.pushLevel(root.history, Math.max(0, ...Object.values(root.latest)))
    }
}
