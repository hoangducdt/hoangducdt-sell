pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/psi.js" as P
import "../lib/proc.js" as Proc
import "../lib/sysinfo.js" as S

Singleton {
    id: root

    readonly property bool on: Config.get("memPressure.warn", true) === true
    readonly property var limits: P.thresholds(Config.get("memPressure.warnPct", 20), Config.get("memPressure.critPct", 10))
    property var psi: null
    property var tracker: P.initial()
    property bool missing: false
    property string pendingLevel: ""
    property var last: null
    property string noticeId: ""
    property var available: null
    readonly property string level: P.level(root.psi, root.limits.warn, root.limits.crit, root.available)

    function check(): void {
        file.reload();
        const p = P.parse(file.text());
        root.missing = p === null;
        root.psi = p;
        if (!p) return;
        meminfo.reload();
        const m = S.memInfo(meminfo.text());
        root.available = m.total > 0 ? 1 - m.usage : null;
        const r = P.step(root.tracker, P.level(p, root.limits.warn, root.limits.crit, root.available), p.some.avg10, Date.now(), root.limits.warn);
        root.tracker = r.state;
        if (r.notice && !ps.running) { root.pendingLevel = r.notice; ps.running = true; }
    }

    FileView { id: file; path: "/proc/pressure/memory"; blockLoading: true; printErrors: false }
    FileView { id: meminfo; path: "/proc/meminfo"; blockLoading: true; printErrors: false }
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
                const top = P.top(text, 3), name = top[0]?.name ?? "";
                if (!P.again(root.last, name, root.pendingLevel, Date.now())) return;
                root.last = { name, lvl: root.pendingLevel, at: Date.now() };
                const list = top.map(t => t.name + " " + t.mb + " MB").join(", ");
                teller.command = Proc.run(Proc.notifyArgv(
                    crit ? I18n.tr("Bộ nhớ quá tải: máy đang chậm") : I18n.tr("Bộ nhớ đang căng"),
                    I18n.tr("Chờ bộ nhớ %1% thời gian (1 phút qua).").arg(Math.round(root.psi?.some.avg60 ?? 0))
                        + (list ? " " + I18n.tr("Dùng nhiều nhất: %1.").arg(list) : ""),
                    { urgency: crit ? "critical" : "normal", icon: "dialog-warning", replace: root.noticeId }));
                teller.running = true;
            }
        }
    }
    Process {
        id: teller
        stdout: StdioCollector { onStreamFinished: if (/^\d+$/.test(text.trim())) root.noticeId = text.trim() }
    }
}
