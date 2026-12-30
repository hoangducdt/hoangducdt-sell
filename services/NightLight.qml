pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/proc.js" as Proc
import "../lib/nightlight.js" as N
import "../lib/clocktext.js" as T

Singleton {
    id: root

    readonly property bool enabled: Config.get("nightLight.enabled", false)
    readonly property string mode: Config.get("nightLight.mode", "schedule")
    readonly property int temperature: Math.max(1000, Math.min(6400, Config.get("nightLight.temperature", 4000)))
    readonly property string order: N.order({ temperature, mode, sunset: T.clock(Config.get("nightLight.sunset"), "19:00"), sunrise: T.clock(Config.get("nightLight.sunrise"), "06:30") })
    readonly property string note: !enabled ? "" : failure !== "" ? failure : N.blocked(lamp) ? I18n.tr("Có màn hình không cho chỉnh màu, hoặc một chương trình khác đang chỉnh") : ""
    property var lamp: null
    property string failure: ""
    property bool started: false
    property bool leaving: false
    property int failures: 0
    property real since: 0

    function toggle(): void {
        Config.set("nightLight.enabled", !enabled);
    }
    function sync(): void {
        failures = 0;
        failure = "";
        retry.stop();
        if (enabled) start();
        else if (proc.running) { leaving = true; proc.running = false; }
    }
    function start(): void {
        if (enabled && !leaving) proc.running = true;
    }

    onEnabledChanged: sync()
    onOrderChanged: if (started) proc.write(order + "\n")
    Component.onCompleted: sync()

    Process {
        id: proc
        stdinEnabled: true
        command: Proc.guarded(Proc.helperArgv(Quickshell.shellDir + "/scripts/night-build.sh", Proc.binDir(Quickshell.env("SELL_NIGHT_BINDIR"), Paths.home) + "/sell-night"))
        stderr: StdioCollector { id: err }
        stdout: SplitParser { onRead: line => { const s = N.parse(line); if (s) { root.lamp = s; root.failure = ""; } } }
        onStarted: {
            root.since = Date.now();
            root.started = true;
            write(root.order + "\n");
        }
        onExited: code => {
            root.started = false;
            root.lamp = null;
            if (root.leaving || !root.enabled) { root.leaving = false; root.start(); return; }
            const last = err.text.trim().split("\n").pop();
            root.failure = code === 3 ? I18n.tr("Phiên này không cho chỉnh màu màn hình") : (code === 4 ? I18n.tr("Chưa build được chương trình nền (cần Go)") : I18n.tr("Chương trình nền đã dừng")) + (last ? ": " + last : "");
            if (code === 3 || code === 4) return;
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
