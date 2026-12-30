import QtQuick
import QtQuick.Layouts
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../widgets"
import "../../lib/sysinfo.js" as Sys
import "../../lib/widgets.js" as W
import "../../lib/perfextra.js" as PE
import "../../lib/proc.js" as Proc

ColumnLayout {
    id: root

    property bool active: true
    readonly property bool want: visible && active
    property int held: 0
    property int tab: 0
    property var prevCores: null
    property var coreList: []
    property var prevDisks: null
    property var diskList: []
    property real lastHwMs: 0
    property var cpuInfo: ({})
    property var memExtra: ({})
    property var uptimeInfo: ({})
    property var gpuExtra: null
    property var netList: []

    function syncHold(): void {
        if (want && !held) held = SysInfo.acquire(root.cells.concat(["cpu", "ram", "gpu", "disk:/"]), false);
        else if (!want && held) { SysInfo.release(held); held = 0; }
    }
    onWantChanged: syncHold()
    onCellsKeyChanged: if (held) { SysInfo.release(held); held = 0; syncHold(); }
    Component.onCompleted: syncHold()
    Component.onDestruction: if (held) SysInfo.release(held)

    property bool compact: false

    spacing: Theme.spacing.large

    readonly property var opts: Sys.perfOptions(Config.get("dashboard.perf", ({})))
    readonly property var rows: root.compact ? root.opts.rows.slice(0, 1) : root.opts.rows
    readonly property var cells: root.rows.reduce((a, r) => a.concat(r), [])
    readonly property string cellsKey: JSON.stringify(cells)
    readonly property var sources: root.cells.filter(id => id !== "net" && ((id !== "gpu" && id !== "vram" && id !== "gputemp") || !!SysInfo.gpu)
                                                      && (!Sys.isHw(id) || Sys.hwKind(id) === "temp"))
    function hue(k) {
        const c = Qt.color(Theme.colors.m3primary);
        return Qt.hsla((Math.max(0, c.hslHue) + k * 0.618034) % 1, Math.max(0.55, c.hslSaturation), c.hslLightness, 1);
    }
    function nameOf(id: string): string {
        if (id.indexOf("disk:") === 0) { const m = SysInfo.mountList.find(x => x.path === id.slice(5)); return I18n.tr("Ổ") + " " + (m?.label || id.slice(5)); }
        if (Sys.isHw(id)) return Sys.hwTitle(SysInfo.hwList, id);
        return ({ cpu: "CPU", temp: I18n.tr("Nhiệt độ CPU"), gpu: "GPU", gputemp: I18n.tr("Nhiệt độ GPU"), vram: "VRAM", ram: "RAM", swap: "Swap" })[id] ?? id;
    }

    Process {
        id: hwSnap
        command: Proc.run(PE.hwSnapshotArgv())
        stdout: StdioCollector {
            onStreamFinished: {
                const nowMs = Date.now();
                const dt = root.lastHwMs > 0 ? Math.max(0.5, (nowMs - root.lastHwMs) / 1000) : 2;
                root.lastHwMs = nowMs;
                const snap = PE.parseHwSnapshot(text);
                const curCores = PE.parseCores(snap.stat);
                root.coreList = PE.coreUsages(root.prevCores, curCores);
                root.prevCores = curCores;
                const curDisks = PE.parseDiskStats(snap.diskstats);
                root.diskList = PE.diskRates(root.prevDisks, curDisks, dt);
                root.prevDisks = curDisks;
                root.cpuInfo = PE.parseCpuInfo(snap.cpu);
                root.memExtra = PE.parseMemExtra(snap.meminfo);
                root.uptimeInfo = PE.parseUptime(snap.uptime, snap.loadavg);
                root.gpuExtra = PE.parseGpuExtra(snap.gpu);
                root.netList = PE.parseNetInfo(snap.net, snap.netspeed);
            }
        }
    }
    Timer {
        running: root.want && !root.compact && root.tab === 0
        repeat: true
        triggeredOnStart: true
        interval: 2000
        onTriggered: if (!hwSnap.running) hwSnap.running = true
    }

    RowLayout {
        visible: !root.compact
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Chip { icon: "monitoring"; text: I18n.tr("Hiệu năng"); selected: root.tab === 0; onClicked: root.tab = 0 }
        Chip { icon: "list_alt"; text: I18n.tr("Tiến trình"); selected: root.tab === 1; onClicked: root.tab = 1 }
        Chip { icon: "miscellaneous_services"; text: I18n.tr("Dịch vụ"); selected: root.tab === 2; onClicked: root.tab = 2 }
    }

    UsageWidget {
        visible: root.compact || root.tab === 0
        Layout.fillWidth: true
        Layout.preferredHeight: root.rows.reduce((h, r) => h + (r.some(c => c !== "net" && W.lookOf(root.opts, c) === "rings") ? (root.compact ? 110 : 150)
                                                              : r.includes("net") ? 100 : 64), 0) + 20
        rows: root.rows
        layout: root.opts.layout
        looks: root.opts.looks
        iface: root.opts.iface
        active: root.want && (root.compact || root.tab === 0)
    }

    RowLayout {
        visible: !root.compact && root.tab === 0
        Layout.fillWidth: true
        spacing: Theme.spacing.large

        ColumnLayout {
            spacing: 4
            StyledText { text: "RAM: " + Sys.formatBytes(SysInfo.mem.used) + " / " + Sys.formatBytes(SysInfo.mem.total) }
            StyledText { visible: !!SysInfo.gpu; text: (SysInfo.gpu?.name ?? "") + ": " + Math.round(SysInfo.gpu?.memUsed ?? 0) + " / " + Math.round(SysInfo.gpu?.memTotal ?? 0) + " MiB" }
            StyledText { text: I18n.tr("Ổ đĩa: ") + Sys.formatBytes(SysInfo.disk.used) + " / " + Sys.formatBytes(SysInfo.disk.total) }
        }
        PerfChart {
            visible: root.sources.length > 0
            Layout.fillWidth: true
            sources: root.sources
            hue: root.hue
            nameOf: root.nameOf
        }
    }

    PerfCores {
        visible: !root.compact && root.tab === 0
        cores: root.coreList
    }

    PerfHardware {
        visible: !root.compact && root.tab === 0
        cpuInfo: root.cpuInfo
        memExtra: root.memExtra
        uptimeInfo: root.uptimeInfo
        disks: root.diskList
        gpuExtra: root.gpuExtra
        netList: root.netList
    }

    PerfProcs {
        visible: !root.compact && root.tab === 1
        Layout.fillWidth: true
        want: root.want && !root.compact && root.tab === 1
    }

    PerfServices {
        visible: !root.compact && root.tab === 2
        Layout.fillWidth: true
        want: root.want && !root.compact && root.tab === 2
    }
}
