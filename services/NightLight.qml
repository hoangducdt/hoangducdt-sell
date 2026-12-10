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
    property real since: 0          // when wlsunset last started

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
        onStarted: root.since = Date.now()
        onExited: {
            if (!root.enabled) return;
            if (JSON.stringify(proc.command) !== JSON.stringify(root.command)) { root.start(); return; }
            // Unexpected exit: back off (1s, 2s, 4s… 5 in a row); a run that lasted counts from
            // zero again (else 5 crashes over a long session turned the night light off for good, 5.68)
            const r = Proc.restartPlan({ fails: root.failures, since: root.since }, Date.now(), { base: 1000, cap: 16000, max: 5 });
            root.failures = r.fails;
            if (r.delay >= 0) { retry.interval = r.delay; retry.start(); }
        }
    }
    Timer {
        id: retry
        onTriggered: root.start()
    }
}
