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
    property var coreHist: ({})
    property var coreKernelHist: ({})
    property int refreshMs: PE.clampRefreshMs(Config.get("dashboard.perf.refreshMs", 2000))
    property var prevDisks: null
    property var diskList: []
    property var diskMeta: ({})
    property var diskHist: ({})
    property real lastHwMs: 0
    property var cpuInfo: ({})
    property var cpuLive: ({})
    property var memExtra: ({})
    property var memBreakdown: ({})
    property var ramModules: null
    property var uptimeInfo: ({})
    property var gpuList: []
    property var gpuHist: ({})
    property var netList: []
    property var prevNetDev: null
    property var netRatesMap: ({})
    property var netHist: ({})
    property var wifiMap: ({})
    property var fansList: []
    property bool staticLoaded: false

    function syncHold(): void {
        if (want && !held) held = SysInfo.acquire(root.cells.concat(["cpu", "ram", "gpu", "disk:/"]), false);
        else if (!want && held) { SysInfo.release(held); held = 0; }
    }
    function loadStatic(): void {
        if (hwStatic.running) return;
        hwStatic.running = true;
    }
    onWantChanged: {
        syncHold();
        if (want && !compact && tab === 0 && !staticLoaded) loadStatic();
    }
    onTabChanged: if (want && !compact && tab === 0 && !staticLoaded) loadStatic()
    onCellsKeyChanged: if (held) { SysInfo.release(held); held = 0; syncHold(); }
    Component.onCompleted: {
        syncHold();
        if (want && !compact && tab === 0 && !staticLoaded) loadStatic();
    }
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
        id: hwStatic
        command: Proc.run(PE.hwStaticArgv())
        stdout: StdioCollector {
            onStreamFinished: {
                const st = PE.parseHwStatic(text);
                root.cpuInfo = PE.parseCpuInfo(st.cpu);
                root.diskMeta = PE.parseDiskMeta(st.lsblk, st.smart);
                root.ramModules = PE.parseRamModules(st.dmi);
                root.staticLoaded = true;
            }
        }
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
                const usages = PE.coreUsages(root.prevCores, curCores);
                root.coreList = usages;
                root.prevCores = curCores;
                const nextCoreHist = Object.assign({}, root.coreHist);
                const nextKernelHist = Object.assign({}, root.coreKernelHist);
                for (let i = 0; i < usages.length; i++) {
                    nextCoreHist[usages[i].id] = PE.pushHist(nextCoreHist, usages[i].id, usages[i].pct, 30);
                    nextKernelHist[usages[i].id] = PE.pushHist(nextKernelHist, usages[i].id, usages[i].kernelPct || 0, 30);
                }
                root.coreHist = nextCoreHist;
                root.coreKernelHist = nextKernelHist;

                const curDisks = PE.parseDiskStats(snap.diskstats);
                const dRates = PE.diskRates(root.prevDisks, curDisks, dt);
                root.diskList = dRates;
                root.prevDisks = curDisks;
                const nextDiskHist = Object.assign({}, root.diskHist);
                for (let i = 0; i < dRates.length; i++) {
                    const d = dRates[i];
                    const h = nextDiskHist[d.name] || { read: [], write: [], busy: [] };
                    nextDiskHist[d.name] = {
                        read: PE.pushHist(h, "read", d.readBps, 30),
                        write: PE.pushHist(h, "write", d.writeBps, 30),
                        busy: PE.pushHist(h, "busy", d.busyPct, 30)
                    };
                }
                root.diskHist = nextDiskHist;

                root.cpuLive = PE.parseCpuLive(snap.cpufreq, snap.proccnt, snap.loadavg, snap.filenr);
                root.memExtra = PE.parseMemExtra(snap.meminfo);
                root.memBreakdown = PE.parseMemBreakdown(snap.meminfo, snap.zram);
                root.uptimeInfo = PE.parseUptime(snap.uptime, snap.loadavg);

                const gpus = PE.parseGpuList(snap.gpu, snap.gpudrm);
                root.gpuList = gpus;
                const nextGpuHist = Object.assign({}, root.gpuHist);
                for (let i = 0; i < gpus.length; i++) {
                    const g = gpus[i];
                    if (g.encPct !== null || g.decPct !== null) {
                        const h = nextGpuHist[g.id] || { enc: [], dec: [] };
                        nextGpuHist[g.id] = {
                            enc: PE.pushHist(h, "enc", g.encPct || 0, 30),
                            dec: PE.pushHist(h, "dec", g.decPct || 0, 30)
                        };
                    }
                }
                root.gpuHist = nextGpuHist;

                root.netList = PE.parseNetInfo(snap.net, snap.netspeed);
                const curNetDev = PE.parseNetDev(snap.netdev);
                const nRates = PE.netRates(root.prevNetDev, curNetDev, dt);
                root.netRatesMap = nRates;
                root.prevNetDev = curNetDev;
                const nextNetHist = Object.assign({}, root.netHist);
                for (const name of Object.keys(nRates)) {
                    const nr = nRates[name];
                    const h = nextNetHist[name] || { rx: [], tx: [] };
                    nextNetHist[name] = {
                        rx: PE.pushHist(h, "rx", nr.rxBps, 30),
                        tx: PE.pushHist(h, "tx", nr.txBps, 30)
                    };
                }
                root.netHist = nextNetHist;
                root.wifiMap = PE.parseWifiInfo(snap.wifi, snap.wireless);
                root.fansList = PE.parseFans(snap.fans);
            }
        }
    }
    Timer {
        running: root.want && !root.compact && root.tab === 0 && root.refreshMs > 0
        repeat: true
        triggeredOnStart: true
        interval: Math.max(500, root.refreshMs)
        onTriggered: if (!hwSnap.running) hwSnap.running = true
    }

    RowLayout {
        visible: !root.compact
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Chip { icon: "monitoring"; text: I18n.tr("Hiệu năng"); selected: root.tab === 0; onClicked: root.tab = 0 }
        Chip { icon: "list_alt"; text: I18n.tr("Tiến trình"); selected: root.tab === 1; onClicked: root.tab = 1 }
        Chip { icon: "manufacturing"; text: I18n.tr("Dịch vụ"); selected: root.tab === 2; onClicked: root.tab = 2 }
        Item { Layout.fillWidth: true }
        Repeater {
            model: PE.REFRESH_RATES
            Chip {
                required property int modelData
                icon: modelData === 0 ? "pause" : ""
                text: modelData === 0 ? I18n.tr("Tạm dừng") : (modelData / 1000) + "s"
                selected: root.refreshMs === modelData
                onClicked: { root.refreshMs = modelData; Config.set("dashboard.perf.refreshMs", modelData); }
            }
        }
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
        coreHist: root.coreHist
        coreKernelHist: root.coreKernelHist
    }

    PerfHardware {
        visible: !root.compact && root.tab === 0
        cpuInfo: root.cpuInfo
        cpuLive: root.cpuLive
        memExtra: root.memExtra
        memBreakdown: root.memBreakdown
        ramModules: root.ramModules
        uptimeInfo: root.uptimeInfo
        disks: root.diskList
        diskMeta: root.diskMeta
        diskHist: root.diskHist
        gpuList: root.gpuList
        gpuHist: root.gpuHist
        netList: root.netList
        netRatesMap: root.netRatesMap
        netHist: root.netHist
        wifiMap: root.wifiMap
        fans: root.fansList
        onRefreshStatic: root.loadStatic()
    }

    PerfProcs {
        visible: !root.compact && root.tab === 1
        Layout.fillWidth: true
        want: root.want && !root.compact && root.tab === 1
        refreshMs: root.refreshMs
    }

    PerfServices {
        visible: !root.compact && root.tab === 2
        Layout.fillWidth: true
        want: root.want && !root.compact && root.tab === 2
    }
}
