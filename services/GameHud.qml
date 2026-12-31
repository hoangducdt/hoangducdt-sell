pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/gamehud.js" as H
import "../lib/gameprofiles.js" as GP
import "../lib/proc.js" as Proc
import "../lib/netping.js" as N

Singleton {
    id: root

    readonly property var baseCfg: H.settings(Config.get("gameHud", ({})))
    readonly property var cfg: H.settings(GP.over(Config.get("gameHud", ({})), GameProfiles.gameHud))
    property var forced: null
    property var sources: ({})
    property string sourceKey: ""
    property bool hasSource: false
    readonly property bool visible: H.shown({ enabled: cfg.enabled, auto: cfg.auto, forced: forced, gameMode: GameMode.active, hasSource: hasSource })
    property var stat: null
    property var source: null
    property string layerState: ""
    property string layerMessage: ""
    property bool building: false
    property bool layerTried: false

    readonly property var hw: {
        const quick = SysInfo.fastMs > 0;
        const g = quick && SysInfo.fastGpu ? SysInfo.fastGpu : SysInfo.gpu, m = quick && SysInfo.fastMem ? SysInfo.fastMem : SysInfo.mem;
        const cpuUse = quick && SysInfo.fastCpu >= 0 ? SysInfo.fastCpu : SysInfo.cpu, cpuTemp = quick && SysInfo.fastCpuTemp > 0 ? SysInfo.fastCpuTemp : SysInfo.cpuTemp;
        return { gpuUse: g ? g.usage * 100 : -1, gpuTemp: g && g.temp > 0 ? g.temp : -1, gpuPower: g && g.power >= 0 ? g.power : -1,
                 vramUsed: g && g.memTotal > 0 ? g.memUsed : -1, vramTotal: g && g.memTotal > 0 ? g.memTotal : -1,
                 cpuUse: SysInfo.users > 0 ? cpuUse * 100 : -1, cpuTemp: cpuTemp, cpuPower: SysInfo.cpuPower, cpuCounter: CpuPower.counter,
                 ramUsed: m.total > 0 ? m.used / 1048576 : -1, ramTotal: m.total > 0 ? m.total / 1048576 : -1, gpuName: g ? g.name : "",
                 cpuName: (/^model name\s*:\s*(.+)$/m.exec(cpuinfo.text()) ?? ["", ""])[1],
                 gpuVendor: H.vendorOf(g ? g.name : "") || (SysInfo.probe?.nvidia ? "nvidia" : SysInfo.probe?.amd ? "amd" : SysInfo.probe?.intel ? "intel" : ""),
                 cpuVendor: H.vendorOf((/^vendor_id\s*:\s*(.+)$/m.exec(cpuinfo.text()) ?? ["", ""])[1]) };
    }

    property bool deskOpen: false
    function act(a: string): void { forced = H.forcedAfter(a, forced, visible, { gameMode: GameMode.active, hasSource: hasSource }); }
    function toggle(): void { act("toggle"); }
    function on(): void { act("on"); }
    function off(): void { act("off"); }
    function reset(): void { sources = ({}); sourceKey = ""; stat = null; }
    function measure(): var { const s = sourceKey ? sources[sourceKey] : null; return s ? H.stats(s.frames, Date.now()) : null; }

    property var seen: []
    property bool live: false
    function ingest(line: string): void {
        const r = H.parseLine(line);
        if (!r) return;
        if (!r.outside && layered.indexOf(r.pid) < 0) layered = layered.concat([r.pid]).slice(-40);
        if (H.doubled(sources, r)) return;
        H.feed(sources, r, Date.now());
        if (r.game) GameSessions.feed(r.exe, r.ft);
        live = true;
        const n = r.exe.toLowerCase();
        if (n && seen.indexOf(n) < 0) seen = seen.concat([n]).slice(-20);
    }

    readonly property bool netOn: visible && cfg.blocks.indexOf("net") >= 0
    property var netWin: []
    readonly property var net: N.stats(netWin)
    property string netHost: ""
    onNetOnChanged: netStart()
    readonly property string netTarget: cfg.netTarget
    onNetTargetChanged: if (netOn) { pinger.running = false; netStart(); }
    function netStart(): void {
        netWin = [];
        if (!netOn) { pinger.running = false; netHost = ""; return; }
        if (netTarget === "router") { if (!gw.running) gw.running = true; }
        else netPing(N.hostFor(netTarget, ""));
    }
    function netPing(h: string): void {
        netHost = h;
        const a = N.argv(h);
        if (!a || !netOn) return;
        pinger.command = Proc.guarded(a);
        pinger.running = true;
    }
    Process {
        id: gw
        command: ["sh", "-c", "ip route show default 2>/dev/null"]
        stdout: StdioCollector { onStreamFinished: root.netPing(N.gateway(text)) }
    }
    Process {
        id: pinger
        stdout: SplitParser { onRead: line => { const r = N.parseLine(line); if (r) root.netWin = N.add(root.netWin, r); } }
        onExited: if (root.netOn) netRetry.restart()
    }
    Timer { id: netRetry; interval: 5000; onTriggered: if (root.netOn && !pinger.running) root.netStart() }

    readonly property string sockPath: Paths.home + "/.local/state/hoangducdt/fps.sock"
    property int failures: 0
    property real since: 0
    property string listenerState: ""
    Process {
        id: listener
        command: Proc.guarded(["python3", "-I", Quickshell.shellDir + "/scripts/fps-listen.py", root.sockPath])
        stdout: SplitParser { onRead: line => root.ingest(line) }
        onRunningChanged: if (running) { root.since = Date.now(); root.listenerState = "ok"; }
        onExited: code => {
            if (!root.cfg.enabled) { root.listenerState = ""; return; }
            const r = Proc.restartPlan({ fails: root.failures, since: root.since }, Date.now(), { base: 1000, cap: 16000, max: 5 });
            if (code !== 3) root.failures = r.fails;
            const n = H.listenerNext(code, r);
            root.listenerState = n.state;
            if (n.retryMs >= 0) { retry.interval = n.retryMs; retry.start(); }
        }
    }
    Timer { id: retry; onTriggered: if (root.cfg.enabled) listener.running = true }
    readonly property bool listen: cfg.enabled
    onListenChanged: { retry.stop(); failures = 0; listener.running = listen; if (listen) check.running = true; }

    readonly property string windowPids: Niri.windows.map(w => w.pid).filter((p, i, a) => p > 0 && a.indexOf(p) === i).sort().join(" ")
    property bool x11: false
    property string askedPids: ""
    onWindowPidsChanged: lookX11()
    function lookX11(): void { if (findX11.running) return; askedPids = windowPids; findX11.running = true; }
    Process {
        id: findX11
        command: ["sh", "-c", 'for p in $1; do read -r c < "/proc/$p/comm" && case $c in xwayland*) echo "$p" ;; esac; done 2>/dev/null; true', "sh", root.askedPids]
        stdout: StdioCollector { onStreamFinished: root.x11 = text.trim() !== "" }
        onExited: if (root.askedPids !== root.windowPids) Qt.callLater(root.lookX11)
    }
    readonly property bool readX11: listen && x11 && listenerState === "ok" && readers.indexOf("x11") >= 0
    onReadX11Changed: { x11Again.stop(); x11Fails = 0; x11Reader.running = readX11; }
    Process {
        id: x11Reader
        command: Proc.guarded([Paths.dataHome + "/hoangducdt/fps-layer/sell-fps-x11"])
        onRunningChanged: if (running) root.x11Since = Date.now()
        onExited: code => {
            if (!root.readX11) return;
            const n = H.readerNext(code, root.x11Fails, Date.now() - root.x11Since);
            root.x11Fails = n.fails;
            if (n.delay >= 0) { x11Again.interval = n.delay; x11Again.start(); }
        }
    }
    property int x11Fails: 0
    property real x11Since: 0
    property var layered: []
    readonly property string waylandAsk: H.waylandArgs({ ready: listen && (cfg.auto || visible || Config.get("gameSessions.enabled", true)) && listenerState === "ok" && readers.indexOf("wayland") >= 0, window: Niri.focusedWindow, fullscreen: Niri.fullscreen, layered: layered }).join(" ")
    property int waylandFails: 0
    property real waylandSince: 0
    onWaylandAskChanged: { waylandFails = 0; waylandReader.running = false; waylandSoon.interval = 700; waylandSoon.restart(); }
    Timer { id: waylandSoon; interval: 700; onTriggered: if (root.waylandAsk && !waylandReader.running) waylandReader.running = true }
    Process {
        id: waylandReader
        command: Proc.guarded([Paths.dataHome + "/hoangducdt/fps-layer/sell-fps-wayland"].concat(root.waylandAsk.split(" ")))
        onRunningChanged: if (running) root.waylandSince = Date.now()
        onExited: code => {
            if (code !== 4 && code !== 7) return;
            const r = Proc.restartPlan({ fails: root.waylandFails, since: root.waylandSince }, Date.now(), { base: 700, cap: 30000 });
            root.waylandFails = r.fails;
            waylandSoon.interval = r.delay;
            waylandSoon.restart();
        }
    }
    Timer { id: x11Again; interval: 5000; onTriggered: if (root.readX11) x11Reader.running = true }

    Timer {
        interval: root.cfg.periodMs
        running: H.ticking({ enabled: root.cfg.enabled, live: root.live, visible: root.visible, forced: root.forced })
        repeat: true
        onTriggered: {
            const now = Date.now();
            root.sources = H.expire(root.sources, now);
            root.live = Object.keys(root.sources).length > 0;
            const fpid = Niri.focusedWindow?.pid ?? 0;
            focusComm.path = fpid > 0 ? "/proc/" + fpid + "/comm" : "";
            if (fpid > 0) focusComm.reload();
            const key = H.pickSource(root.sources, fpid, now);
            root.sourceKey = key;
            root.hasSource = H.followed(root.sources, key, fpid, fpid > 0 ? focusComm.text().trim() : "", Niri.fullscreen);
            const s = key ? root.sources[key] : null;
            root.source = s ? { pid: s.pid, exe: s.exe } : null;
            root.stat = s && root.visible ? H.stats(s.frames, now) : null;
            root.act("tick");
        }
    }

    FileView { id: focusComm; blockLoading: true; printErrors: false }
    FileView { id: cpuinfo; path: "/proc/cpuinfo"; blockLoading: true; printErrors: false }

    property int held: 0
    property int heldMs: 0
    function hold(): void {
        if (held) { SysInfo.release(held); held = 0; }
        heldMs = cfg.periodMs;
        if (visible) held = SysInfo.acquireEvery(["cpu", "temp", "gpu", "vram", "ram", "power"], heldMs);
    }
    onVisibleChanged: hold()
    Connections { target: root; function onCfgChanged() { if (root.held && root.cfg.periodMs !== root.heldMs) root.hold(); } }

    FileView {
        id: excludeFile
        path: Paths.configDir + "/fps-layer.exclude"
        atomicWrites: true
        printErrors: false
    }
    FileView {
        id: gamesFile
        path: Paths.configDir + "/fps-layer.games"
        atomicWrites: true
        printErrors: false
    }
    readonly property var layerFiles: H.layerFiles(baseCfg, GameProfiles.profiles, Apps.list)
    readonly property string excludeText: layerFiles.exclude
    readonly property string gamesText: layerFiles.games
    onExcludeTextChanged: { excludeFile.setText(excludeText); x11Reader.running = false; waylandReader.running = false; waylandSoon.restart(); }
    onGamesTextChanged: { gamesFile.setText(gamesText); x11Reader.running = false; waylandReader.running = false; waylandSoon.restart(); }
    Component.onCompleted: { excludeFile.setText(excludeText); gamesFile.setText(gamesText); check.running = true; listener.running = listen; }

    readonly property string buildScript: Quickshell.shellDir + "/scripts/fps-layer-build.sh"
    Process {
        id: check
        command: Proc.run([root.buildScript, "--check"])
        stdout: StdioCollector {
            onStreamFinished: {
                const c = H.layerCheck(text);
                root.readers = c.readers;
                root.layerState = c.state === "missing" && root.noHeaders ? "noheaders" : c.state;
                if (H.shouldBuild({ listen: root.listen, state: root.layerState, tried: root.layerTried })) { root.layerTried = true; root.rebuildLayer(); }
            }
        }
    }
    property var readers: []
    property bool noHeaders: false
    function rebuildLayer(): void { if (!building) { building = true; build.running = true; } }
    Process {
        id: build
        command: Proc.run([root.buildScript])
        stdout: StdioCollector { id: buildOut }
        onExited: code => {
            root.building = false;
            root.layerMessage = code === 5 ? buildOut.text.trim().replace(/^build failed: /, "") : "";
            root.noHeaders = code === 3;
            if (code === 4) root.layerState = "nocompiler";
            else if (code === 5) root.layerState = "failed";
            else check.running = true;
        }
    }
}
