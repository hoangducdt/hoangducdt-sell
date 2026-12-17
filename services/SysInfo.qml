pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/sysinfo.js" as Sys
import "../lib/widgets.js" as W
import "../lib/proc.js" as Proc

// CPU / RAM / GPU / temperature / disk. Polls only while something uses it, and only what its
// users show: acquire(keys) (cell ids, null = everything) returns a token for release(token).
// GPU: NVIDIA through nvidia-smi only while the card is awake (a laptop's sleeping dGPU stays
// asleep), AMD from sysfs (no process); disks every 30 s.
Singleton {
    id: root

    property var holders: ({})        // token → { gpu, temp, disk, paths, fast } (lib/sysinfo.js needsOf)
    property int nextToken: 1
    readonly property int users: Object.keys(holders).length
    readonly property bool needGpu: Object.values(holders).some(n => n.gpu)
    readonly property bool needTemp: Object.values(holders).some(n => n.temp)
    readonly property bool needDisk: Object.values(holders).some(n => n.disk)
    readonly property bool needPower: Object.values(holders).some(n => n.power)
    property var probe: null          // lib/sysinfo.js gpuProbe (found once)
    property int tick: 0
    property real cpu: 0
    property real cpuTemp: -1
    property real cpuPower: -1        // W, from RAPL (lib/sysinfo.js raplWatts); -1 = not read / not readable
    // the Game HUD's quicker beat, read apart (5.73 M6: it used to speed up the bar chip, the widgets and
    // the Performance history too): its own readings, the others keep theirs
    readonly property int fastMs: Sys.fastPeriod(root.holders)
    property real fastCpu: -1
    property var fastMem: null
    property var fastGpu: null
    property real fastCpuTemp: -1
    property string fastLastCpu: ""
    property var nvLatest: null       // nvStream's newest line, for the quick beat (nvLast is taken by the slow one)
    property var mem: ({ total: 0, used: 0, usage: 0 })
    property var gpu: null
    property var nvLast: null         // nvStream's latest reading, applied on the Timer's beat (one redraw per period)
    property var disk: ({ total: 0, used: 0, usage: 0 })
    property var cpuHistory: []
    property var perfHistory: ({})    // resource id → [0..1] (lib/sysinfo.js pushHistory, resourceRead)
    // network rate of every up interface (bytes/s), for the "net" resource
    readonly property var net: root.rate("auto")
    // the readings lib/sysinfo.js resourceRead takes
    readonly property var readings: ({ cpu: root.cpu, cpuTemp: root.cpuTemp, mem: root.mem, gpu: root.gpu, disks: root.disks, net: root.net, hw: root.hw })
    // 6.61: hwmon sensors (temperatures, fans, voltages: lib/sysinfo.js hwSensors) — listed once, when a
    // holder shows one ("hw:…" ids) or Settings asks (loadSensors); only the shown ones are read, a
    // FileView each (no process per sample)
    property var hwList: []
    property bool hwProbed: false
    property var hw: ({})             // id → °C / RPM / V (null: not read)
    readonly property var hwWant: Sys.hwWanted(root.holders)
    function loadSensors(): void { if (!hwProbe.running) hwProbe.running = true; }
    onHwWantChanged: if (hwWant.length && !hwProbed) loadSensors()
    Process {
        id: hwProbe
        command: ["sh", "-c", 'for f in /sys/class/hwmon/hwmon*/temp*_input /sys/class/hwmon/hwmon*/fan*_input /sys/class/hwmon/hwmon*/in*_input; do [ -e "$f" ] || continue; h=${f%/*}; d=$(readlink -f "$h/device" 2>/dev/null); printf "%s\t%s\t%s\t%s\n" "$(cat "$h/name" 2>/dev/null)" "${d##*/}" "$f" "$(cat "${f%_input}_label" 2>/dev/null)"; done']
        stdout: StdioCollector { onStreamFinished: { root.hwList = Sys.hwSensors(text); root.hwProbed = true; root.readHw(); } }
    }
    Instantiator {
        id: hwFiles
        model: root.hwWant.map(id => root.hwList.find(x => x.id === id)).filter(x => !!x)
        delegate: FileView {
            required property var modelData
            path: modelData.path
            blockLoading: true
            printErrors: false
        }
    }
    function readHw(): void {
        const o = {};
        for (let i = 0; i < hwFiles.count; i++) {
            const f = hwFiles.objectAt(i);
            if (!f) continue;
            f.reload();
            o[f.modelData.id] = Sys.hwValue(f.modelData.kind, f.text());
        }
        hw = o;
    }
    // the mounted disks (Settings lists one item per disk): read now if nobody uses SysInfo yet
    function loadMounts(): void { if (!mountsProc.running) mountsProc.running = true; }
    property string lastCpu: ""
    // Network: two /proc/net/dev snapshots → rate(iface) in bytes/s
    property var netPrev: null
    property var netCur: null
    property real netPrevAt: 0
    property real netCurAt: 0
    readonly property var ifaces: Sys.netIfaces(netCur)
    function rate(iface: string): var { return Sys.netRate(netPrev, netCur, (netCurAt - netPrevAt) / 1000, iface); }
    // Last ~2 minutes of /proc/net/dev snapshots ({ t, dev }) for graphs
    property var netSnaps: []
    function history(iface: string): var {
        const out = [];
        for (let i = 1; i < netSnaps.length; i++)
            out.push(Sys.netRate(netSnaps[i - 1].dev, netSnaps[i].dev, (netSnaps[i].t - netSnaps[i - 1].t) / 1000, iface));
        return out;
    }
    // Disks: "/" plus every mount a usage widget or a holder (the bar's resources module, the
    // Performance tab: "disk:<path>" items) asks for
    readonly property var mounts: {
        const s = ["/"];
        for (const n of Object.values(root.holders)) for (const p of (n.paths ?? [])) if (s.indexOf(p) < 0) s.push(p);
        // desktop widgets and the lock screen's (its layout lives in the login theme options)
        const lockWs = (LoginTheme.opts?.layout?.widgets ?? []).map(w => ({ type: w.type, options: w.opts }));
        for (const w of (Config.get("desktop.widgets", []) || []).concat(lockWs))
            if (w.type === "usage")
                for (const row of W.usageRows(w.options))
                    for (const c of row)
                        if (c.indexOf("disk:") === 0 && s.indexOf(c.slice(5)) < 0) s.push(c.slice(5));
        return s;
    }
    // Data disks to choose from (one per device; read when something starts using SysInfo)
    property var mountList: []
    Process {
        id: mountsProc
        command: Proc.run(["findmnt", "-rn", "--real", "-o", "TARGET,SOURCE,FSTYPE,LABEL"])
        stdout: StdioCollector { onStreamFinished: root.mountList = W.parseMounts(text) }
    }
    property var disks: ({})

    // glance: only glanced at (bar chip, desktop widget) — read every 5 s unless a close user is on
    function acquire(keys: var, glance: bool): int {
        const t = nextToken++;
        const h = Object.assign({}, holders); h[t] = Sys.needsOf(keys ?? null, !!glance); holders = h;
        if (users === 1) { mountsProc.running = true; tick = 0; }
        if (needGpu && !probe && !gpuProbe.running) gpuProbe.running = true;
        return t;
    }
    // a holder with its own beat (the Game HUD: every 0.25–2 s while it shows)
    function acquireEvery(keys: var, ms: int): int {
        const t = acquire(keys, false);
        const h = Object.assign({}, holders); h[t] = Sys.needsOf(keys ?? null, false, ms); holders = h;
        return t;
    }
    function release(token: int): void {
        const h = Object.assign({}, holders); delete h[token]; holders = h;
        if (users <= 0) { lastCpu = ""; netPrev = null; netCur = null; netSnaps = []; } // next samples start fresh
        if (!needGpu) { gpu = null; nvLast = null; }
        if (!needPower) { cpuPower = -1; raplPrev = null; }
        if (!hwWant.length) hw = ({});
        if (fastMs === 0) { fastCpu = -1; fastMem = null; fastGpu = null; fastCpuTemp = -1; fastLastCpu = ""; nvLatest = null; }
    }
    function readGpu(): void {
        if (!probe) return;
        if (Sys.nvidiaStream(probe)) { if (nvLast) { gpu = Sys.smoothGpu(gpu, nvLast); nvLast = null; } return; }  // nvStream below
        if (probe.nvidia && probe.smi) {
            nvState.reload();
            if (Sys.gpuAwake(nvState.text())) nv.running = true;
            else gpu = null;                                   // asleep: not woken to be measured
        } else if (probe.amd) {
            const a = amdNow();
            gpu = a ? Sys.smoothGpu(gpu, a) : null;
        }
    }
    // the AMD card from its sysfs files; null while it sleeps (a laptop dGPU stays asleep: reading
    // gpu_busy_percent would wake it)
    function amdNow(): var {
        amdState.reload();
        if (!Sys.gpuAwake(amdState.text())) return null;
        amdBusy.reload(); amdUsed.reload(); amdTotal.reload(); if (probe.amdTemp) amdTemp.reload();
        if (probe.amdPower) amdPower.reload();
        return Sys.amdGpu(amdBusy.text(), amdUsed.text(), amdTotal.text(), probe.amdTemp ? amdTemp.text() : "", probe.amdPower ? amdPower.text() : "", probe.amdName);
    }
    function readFast(): void {
        statFast.reload();
        const line = statFast.text().split("\n")[0];
        if (line) { if (fastLastCpu) fastCpu = Sys.cpuUsage(fastLastCpu, line); fastLastCpu = line; }
        memFast.reload();
        fastMem = Sys.memInfo(memFast.text());
        if (tempFile) { cpuTempFv.reload(); fastCpuTemp = Sys.milliC(cpuTempFv.text()); } else fastCpuTemp = cpuTemp;
        if (needPower) readPower();
        if (!probe) return;
        if (Sys.nvidiaStream(probe)) { if (nvLatest) fastGpu = Sys.smoothGpu(fastGpu, nvLatest); }
        else if (probe.amd) { const a = amdNow(); fastGpu = a ? Sys.smoothGpu(fastGpu, a) : null; }
        else fastGpu = gpu;
    }
    FileView { id: statFast; path: root.fastMs > 0 ? "/proc/stat" : ""; blockLoading: true; printErrors: false }
    FileView { id: memFast; path: root.fastMs > 0 ? "/proc/meminfo" : ""; blockLoading: true; printErrors: false }
    Timer {
        interval: Math.max(250, root.fastMs)
        running: root.fastMs > 0 && !Idle.screensOff
        repeat: true
        triggeredOnStart: true
        onTriggered: root.readFast()
    }
    // the cards on the PCI bus (display class 0x03…) and whether nvidia-smi is there — once
    Process {
        id: gpuProbe
        command: ["sh", "-c", 'for d in /sys/bus/pci/devices/*; do case "$(cat "$d/class" 2>/dev/null)" in 0x03*) echo card; case "$(cat "$d/vendor")" in 0x10de) echo "nvidia $d $(cat "$d/boot_vga" 2>/dev/null)";; 0x8086) echo "intel $d";; 0x1002) echo "amd $d $(cat "$d/boot_vga" 2>/dev/null)"; for t in "$d"/hwmon/hwmon*/temp1_input; do [ -e "$t" ] && echo "amdtemp $t"; done; for t in "$d"/hwmon/hwmon*/power1_average; do [ -e "$t" ] && echo "amdpower $t"; done; echo "gpuname $d $(lspci -mms "${d##*/}" 2>/dev/null)";; esac;; esac; done; command -v nvidia-smi >/dev/null && echo smi']
        stdout: StdioCollector { onStreamFinished: { root.probe = Sys.gpuProbe(text); root.readGpu(); } }
    }
    FileView { id: nvState; path: root.probe?.nvidia ? root.probe.nvidia + "/power/runtime_status" : ""; blockLoading: true; printErrors: false }
    FileView { id: amdState; path: root.probe?.amd ? root.probe.amd + "/power/runtime_status" : ""; blockLoading: true; printErrors: false }
    FileView { id: amdBusy; path: root.probe?.amd ? root.probe.amd + "/gpu_busy_percent" : ""; blockLoading: true; printErrors: false }
    FileView { id: amdUsed; path: root.probe?.amd ? root.probe.amd + "/mem_info_vram_used" : ""; blockLoading: true; printErrors: false }
    FileView { id: amdTotal; path: root.probe?.amd ? root.probe.amd + "/mem_info_vram_total" : ""; blockLoading: true; printErrors: false }
    FileView { id: amdTemp; path: root.probe?.amdTemp ?? ""; blockLoading: true; printErrors: false }
    FileView { id: amdPower; path: root.probe?.amdPower ?? ""; blockLoading: true; printErrors: false }
    // CPU package energy (Intel and AMD Zen expose it as intel-rapl:0); root-only on some kernels → cell hidden
    property var raplPrev: null
    FileView { id: rapl; path: root.needPower ? "/sys/class/powercap/intel-rapl:0/energy_uj" : ""; blockLoading: true; printErrors: false }
    FileView { id: raplMax; path: root.needPower ? "/sys/class/powercap/intel-rapl:0/max_energy_range_uj" : ""; blockLoading: true; printErrors: false }
    function readPower(): void {
        rapl.reload();
        const uj = parseFloat(rapl.text()), now = Date.now();
        if (isNaN(uj)) { cpuPower = -1; raplPrev = null; return; }
        if (raplPrev) {
            const w = Sys.raplWatts(raplPrev.uj, raplPrev.ms, uj, now, parseFloat(raplMax.text()));
            if (w !== null) cpuPower = w;
        }
        raplPrev = { uj: uj, ms: now };
    }

    Timer {
        interval: Sys.period(root.holders)
        running: root.users > 0 && !Idle.screensOff   // screens off (idle): nobody sees the gauges
        repeat: true
        triggeredOnStart: true
        onTriggered: {
            stat.reload();
            meminfo.reload();
            netdev.reload();
            if (root.needTemp) {
                if (root.tempFile === null) { if (!tempProbe.running) tempProbe.running = true; }
                else if (root.tempFile !== "") { cpuTempFv.reload(); root.cpuTemp = Sys.milliC(cpuTempFv.text()); }
                else sensors.running = true;                    // no known hwmon file: sensors -j
            }
            if (root.needGpu) root.readGpu();
            if (root.hwWant.length) root.readHw();
            if (root.needPower && root.fastMs === 0) root.readPower();
            if (root.needDisk && root.tick % 15 === 0) df.running = true;     // every 30 s
            // the Performance tab's graph: one sample per source each beat (the last 2 minutes)
            const r = root.readings, sample = {};
            for (const k of Sys.RESOURCES.concat(Object.keys(root.disks).map(p => "disk:" + p), root.hwWant)) sample[k] = Sys.resourceRead(k, r).value;
            root.perfHistory = Sys.pushHistory(root.perfHistory, sample, 60);
            root.tick++;
        }
    }

    FileView {
        id: stat
        path: "/proc/stat"
        onLoaded: {
            const line = text().split("\n")[0];
            root.cpu = Sys.cpuUsage(root.lastCpu, line);
            root.lastCpu = line;
            root.cpuHistory = root.cpuHistory.concat([root.cpu]).slice(-60);
        }
    }
    FileView {
        id: meminfo
        path: "/proc/meminfo"
        onLoaded: root.mem = Sys.memInfo(text())
    }
    // CPU temperature straight from hwmon (no process per sample); found once
    property var tempFile: null       // null = not looked yet, "" = none (sensors -j)
    Process {
        id: tempProbe
        command: ["sh", "-c", 'for l in /sys/class/hwmon/hwmon*/temp*_label; do h=${l%/*}; printf "%s\\t%s\\t%s\\n" "$(cat "$h/name")" "$(cat "$l")" "${l%_label}_input"; done 2>/dev/null']
        stdout: StdioCollector { onStreamFinished: root.tempFile = Sys.cpuTempFile(text) }
    }
    FileView { id: cpuTempFv; path: root.tempFile ?? ""; blockLoading: true; printErrors: false }
    Process {
        id: sensors
        command: Proc.run(["sensors", "-j"])
        stdout: StdioCollector {
            onStreamFinished: { try { root.cpuTemp = Sys.cpuTemp(JSON.parse(text)); } catch (e) {} }
        }
    }
    Process {
        id: nv
        command: Proc.run(["nvidia-smi", Sys.NV_QUERY, "--format=csv,noheader,nounits"])
        stdout: StdioCollector {
            onStreamFinished: root.gpu = Sys.smoothGpu(root.gpu, Sys.nvidia(text.split("\n")[0]))
        }
    }
    // the only card (a desktop's): one nvidia-smi printing a line every beat (2 s; the Game HUD's own
    // beat while it shows) while anything shows the GPU — restarted when the beat changes
    readonly property int nvMs: root.fastMs > 0 ? root.fastMs : Sys.period(root.holders)
    property bool nvRestarting: false
    onNvMsChanged: if (nvStream.running) { nvRestarting = true; Qt.callLater(() => root.nvRestarting = false); }
    Process {
        id: nvStream
        running: root.needGpu && Sys.nvidiaStream(root.probe) && !Idle.screensOff && !root.nvRestarting
        command: Proc.guarded(["nvidia-smi", Sys.NV_QUERY, "--format=csv,noheader,nounits", "-lms", String(root.nvMs)])
        stdout: SplitParser { onRead: line => { const g = Sys.nvidia(line); if (g) { root.nvLast = g; root.nvLatest = g; } } }
    }
    Process {
        id: df
        // One df for every path (a widget can watch any directory: keyed by the path as requested,
        // the file column); a missing path just yields no row.
        command: Proc.run(["df", "-B1", "--output=file,size,used", "--"].concat(root.mounts))
        stdout: StdioCollector {
            onStreamFinished: {
                const d = Sys.dfFiles(text);
                root.disks = d;
                if (d["/"]) root.disk = d["/"];
            }
        }
    }
    FileView {
        id: netdev
        path: "/proc/net/dev"
        onLoaded: {
            root.netPrev = root.netCur; root.netPrevAt = root.netCurAt;
            root.netCur = Sys.netDev(text()); root.netCurAt = Date.now();
            root.netSnaps = root.netSnaps.concat([{ t: root.netCurAt, dev: root.netCur }]).slice(-61);
        }
    }
}
