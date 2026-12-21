pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/diskwarn.js" as D
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property bool on: Config.get("disks.warn", true)
    readonly property int warnPct: Config.get("disks.warnPct", 90)
    readonly property int critPct: Config.get("disks.critPct", 97)
    readonly property var watched: D.paths(Config.get("disks.watch", []))
    property var levels: ({})
    property var disks: ({})
    function level(usage: real): string { return D.level(usage, root.warnPct, root.critPct); }
    function check(): void { if (root.on && !df.running) df.running = true; }

    Timer {
        running: root.on
        interval: root.disks && Object.keys(root.disks).length ? 600000 : 60000
        repeat: true
        onTriggered: root.check()
    }
    Process {
        id: df
        command: Proc.run(["df", "-B1", "--output=file,size,used,avail", "--"].concat(root.watched))
        stdout: StdioCollector {
            onStreamFinished: {
                root.disks = D.parseDf(text);
                const r = D.crossings(root.levels, root.disks, root.warnPct, root.critPct);
                root.levels = r.levels;
                for (const n of r.notices)
                    Quickshell.execDetached(Proc.notifyArgv(
                        n.level === "crit" ? I18n.tr("Ổ đĩa sắp đầy: %1").arg(n.path) : I18n.tr("Ổ đĩa gần đầy: %1").arg(n.path),
                        I18n.tr("Đã dùng %1%, còn trống %2.").arg(Math.round(n.usage * 100)).arg(D.gb(n.avail)),
                        { urgency: n.level === "crit" ? "critical" : "normal", icon: "drive-harddisk" }));
            }
        }
    }
}
