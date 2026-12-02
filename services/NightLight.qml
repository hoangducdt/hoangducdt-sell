pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/proc.js" as Proc

// Blue-light filter via wlsunset. "always" = warm all day; "schedule" = sunset → sunrise.
// The process is driven imperatively from sync() (no binding on `running` that could break),
// with backoff if wlsunset keeps exiting.
Singleton {
    id: root

    readonly property bool enabled: Config.get("nightLight.enabled", false)
    readonly property string mode: Config.get("nightLight.mode", "schedule")
    readonly property int temperature: Math.max(1000, Math.min(6400, Config.get("nightLight.temperature", 4000)))
    readonly property var command: Proc.guarded(mode === "always"
        ? ["wlsunset", "-t", String(temperature), "-T", String(temperature + 1)]
        : ["wlsunset", "-t", String(temperature), "-T", "6500", "-S", Config.get("nightLight.sunrise", "06:30"), "-s", Config.get("nightLight.sunset", "19:00")])
    property int failures: 0

    function toggle(): void {
        Config.set("nightLight.enabled", !enabled);
    }
    function sync(): void {
        failures = 0;
        retry.stop();
        if (proc.running) proc.running = false; // onExited starts the new one
        else start();
    }
    function start(): void {
        if (!enabled) return;
        proc.command = command;
        proc.running = true;
    }

    onEnabledChanged: sync()
    // a dragged temperature slider changes the command at every step: restart wlsunset once it rests
    onCommandChanged: settle.restart()
    Timer { id: settle; interval: 400; onTriggered: root.sync() }
    Component.onCompleted: sync()

    Process {
        id: proc
        onExited: {
            if (!root.enabled) return;
            if (JSON.stringify(proc.command) !== JSON.stringify(root.command)) { root.start(); return; }
            // Unexpected exit: back off (1s, 2s, 4s… up to 5 tries).
            if (root.failures < 5) {
                retry.interval = 1000 * Math.pow(2, root.failures++);
                retry.start();
            }
        }
    }
    Timer {
        id: retry
        onTriggered: root.start()
    }
}
