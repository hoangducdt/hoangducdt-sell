pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/updates.js" as U
import "../lib/period.js" as P
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

// Package updates waiting (lib/updates.js): checked 3 min after start, then every
// updates.intervalHours (6), and when the system panel opens if the last check is > 30 min old.
// One short process per check; nothing runs in between. Upgrading opens a terminal.
Singleton {
    id: root

    readonly property bool enabled: Config.get("updates.check", true)
    readonly property real intervalMs: P.periodMs(Config.get("updates.intervalHours", 6), 3600e3, 6, 1, 168)
    property var result: ({ ok: false, helper: "", repo: [], aur: [], count: 0, review: false })
    readonly property int count: result.ok ? result.count : 0
    property real lastCheck: 0
    readonly property bool checking: proc.running
    readonly property bool failed: lastCheck > 0 && !result.ok

    function check(forced: bool): void {
        if (!enabled || proc.running || upgrader.running) return;
        if (U.due(lastCheck, Date.now(), intervalMs, forced)) proc.running = true;
    }
    function upgrade(closeText: string): void {
        if (upgrader.running) return;
        upgrader.command = Mt.inTerminal(Config.terminal(), closeText, U.upgradeArgv(result.helper, result.review), L.terminalArgv);
        upgrader.running = true;
    }

    Process {
        id: proc
        command: Proc.guarded(["sh", "-c", U.CHECK])
        stdout: StdioCollector { onStreamFinished: { root.result = U.parse(text); root.lastCheck = Date.now(); } }
    }
    // the terminal running the upgrade: when it closes, check again
    Process {
        id: upgrader
        onExited: { root.lastCheck = 0; root.check(false); }
    }
    Timer {
        running: root.enabled
        interval: root.lastCheck ? root.intervalMs : 180000
        repeat: true
        onTriggered: root.check(false)
    }
}
