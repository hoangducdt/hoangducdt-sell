pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/psi.js" as P
import "../lib/proc.js" as Proc

// Memory pressure (6.41, lib/psi.js): /proc/pressure/memory read every 10 seconds while memPressure.warn
// is on (a file read, no process); a notice per episode naming the biggest processes (one ps, only then).
// No PSI in the kernel (or a container without it) → nothing runs.
Singleton {
    id: root

    readonly property bool on: Config.get("memPressure.warn", true) === true
    readonly property var limits: P.thresholds(Config.get("memPressure.warnPct", 20), Config.get("memPressure.critPct", 10))
    property var psi: null                 // P.parse() of the last read
    property var tracker: P.initial()
    property bool missing: false
    property string pendingLevel: ""
    readonly property string level: P.level(root.psi, root.limits.warn, root.limits.crit)

    function check(): void {
        file.reload();
        const p = P.parse(file.text());
        root.missing = p === null;
        root.psi = p;
        if (!p) return;
        const r = P.step(root.tracker, P.level(p, root.limits.warn, root.limits.crit), p.some.avg10, Date.now(), root.limits.warn);
        root.tracker = r.state;
        if (r.notice && !ps.running) { root.pendingLevel = r.notice; ps.running = true; }
    }

    FileView { id: file; path: "/proc/pressure/memory"; blockLoading: true; printErrors: false }
    Timer {
        running: root.on && !root.missing
        interval: 10000
        repeat: true
        triggeredOnStart: true
        onTriggered: root.check()
    }
    Process {
        id: ps
        command: Proc.run(["ps", "-eo", "rss=,comm=", "--sort=-rss"])
        stdout: StdioCollector {
            onStreamFinished: {
                const crit = root.pendingLevel === "crit";
                const list = P.top(text, 3).map(t => t.name + " " + t.mb + " MB").join(", ");
                Quickshell.execDetached(Proc.notifyArgv(
                    crit ? I18n.tr("Hết bộ nhớ: hệ thống đang nghẽn") : I18n.tr("Bộ nhớ đang căng"),
                    I18n.tr("Chờ bộ nhớ %1% thời gian (10 giây qua).").arg(Math.round(root.psi?.some.avg10 ?? 0))
                        + (list ? " " + I18n.tr("Dùng nhiều nhất: %1.").arg(list) : ""),
                    { urgency: crit ? "critical" : "normal", icon: "dialog-warning" }));
            }
        }
    }
}
