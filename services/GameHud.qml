pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/gamehud.js" as H
import "../lib/gameprofiles.js" as GP
import "../lib/proc.js" as Proc
import "../lib/netping.js" as N

// The Game HUD's numbers (5.72, docs/5.72-game-hud.md): frametimes from the Vulkan layer
// (native/fps-layer, over ~/.local/state/hoangducdt/fps.sock — under HOME: Steam's container shares
// home, not the runtime dir — read by scripts/fps-listen.py), hardware from SysInfo while the HUD shows, and whether it shows.
Singleton {
    id: root

    // (6.147: a game's profile laid over the settings while it is open)
    readonly property var cfg: H.settings(GP.over(Config.get("gameHud", ({})), GameProfiles.gameHud))
    property var forced: null          // a hand choice (toggle / IPC / bind): true | false | null
    property var sources: ({})         // lib/gamehud.js feed
    property string sourceKey: ""
    // the source is the focused window's (lib/gamehud.js followed): only then does it show the HUD by itself
    property bool hasSource: false
    readonly property bool visible: H.shown({ enabled: cfg.enabled, auto: cfg.auto, forced: forced, gameMode: GameMode.active, hasSource: hasSource })
    property var stat: null            // lib/gamehud.js stats of the followed game, null without one
    property var source: null          // { pid, exe }
    property string layerState: ""     // ok | stale | missing | noheaders | nocompiler | failed | "" (not checked yet)
    property string layerMessage: ""   // a failed build: the compiler's last words
    property bool building: false

    // hardware: missing values -1
    readonly property var hw: {
        // the quick readings taken at the HUD's own beat (SysInfo fast*), else the usual ones
        const quick = SysInfo.fastMs > 0;
        const g = quick && SysInfo.fastGpu ? SysInfo.fastGpu : SysInfo.gpu, m = quick && SysInfo.fastMem ? SysInfo.fastMem : SysInfo.mem;
        const cpuUse = quick && SysInfo.fastCpu >= 0 ? SysInfo.fastCpu : SysInfo.cpu, cpuTemp = quick && SysInfo.fastCpuTemp > 0 ? SysInfo.fastCpuTemp : SysInfo.cpuTemp;
        return { gpuUse: g ? g.usage * 100 : -1, gpuTemp: g && g.temp > 0 ? g.temp : -1, gpuPower: g && g.power >= 0 ? g.power : -1,
                 vramUsed: g && g.memTotal > 0 ? g.memUsed : -1, vramTotal: g && g.memTotal > 0 ? g.memTotal : -1,
                 cpuUse: SysInfo.users > 0 ? cpuUse * 100 : -1, cpuTemp: cpuTemp, cpuPower: SysInfo.cpuPower,
                 ramUsed: m.total > 0 ? m.used / 1048576 : -1, ramTotal: m.total > 0 ? m.total / 1048576 : -1, gpuName: g ? g.name : "",
                 cpuName: (/^model name\s*:\s*(.+)$/m.exec(cpuinfo.text()) ?? ["", ""])[1],
                 // the makers (the HUD's colours by default): from the GPU's name, else the PCI cards found
                 gpuVendor: H.vendorOf(g ? g.name : "") || (SysInfo.probe?.nvidia ? "nvidia" : SysInfo.probe?.amd ? "amd" : SysInfo.probe?.intel ? "intel" : ""),
                 cpuVendor: H.vendorOf((/^vendor_id\s*:\s*(.+)$/m.exec(cpuinfo.text()) ?? ["", ""])[1]) };
    }

    property bool deskOpen: false        // 6.115: the game desk (modules/gamehud/GameDesk.qml)
    function act(a: string): void { forced = H.forcedAfter(a, forced, visible, { gameMode: GameMode.active, hasSource: hasSource }); }
    function toggle(): void { act("toggle"); }
    function on(): void { act("on"); }
    function off(): void { act("off"); }
    // start the numbers over (AVG / 1 % / 0.1 % low over what comes next — a benchmark run)
    function reset(): void { sources = ({}); sourceKey = ""; stat = null; }
    function measure(): var { const s = sourceKey ? sources[sourceKey] : null; return s ? H.stats(s.frames, Date.now()) : null; }

    // the programs measured this session (Settings: one click to exclude one)
    property var seen: []
    property bool live: false          // a source reported since the last tick found none (H.ticking)
    function ingest(line: string): void {
        const r = H.parseLine(line);
        if (!r) return;
        H.feed(sources, r, Date.now());   // in place: the Timer below reads it
        GameSessions.feed(r.exe, r.ft);   // 6.148: the session's report, whether the HUD shows or not
        live = true;
        const n = r.exe.toLowerCase();
        if (n && seen.indexOf(n) < 0) seen = seen.concat([n]).slice(-20);
    }

    // ── 6.114: the network (lib/netping.js) — ping once a second, only while the HUD shows the block ──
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
        // (the network went away and ping gave up: try again in 5 s while still shown)
        onExited: if (root.netOn) netRetry.restart()
    }
    Timer { id: netRetry; interval: 5000; onTriggered: if (root.netOn && !pinger.running) root.netStart() }

    // ── the socket the layer connects to ───────────────────────────────────────────────────────
    // scripts/fps-listen.py, not Quickshell's SocketServer: that logs a warning each time a game
    // closes its end (QLocalSocket::PeerClosedError), a normal event here
    readonly property string sockPath: Paths.home + "/.local/state/hoangducdt/fps.sock"
    property int failures: 0
    property real since: 0
    property string listenerState: ""   // ok | busy (another shell has the socket) | restarting | failed
    Process {
        id: listener
        command: Proc.guarded(["python3", "-I", Quickshell.shellDir + "/scripts/fps-listen.py", root.sockPath])
        stdout: SplitParser { onRead: line => root.ingest(line) }
        onRunningChanged: if (running) { root.since = Date.now(); root.listenerState = "ok"; }
        onExited: code => {
            if (!root.cfg.enabled) { root.listenerState = ""; return; }
            // died: back off (1 s, 2 s, 4 s… 5 in a row; a run that lasted counts from zero again), then
            // say so in Settings; another shell holding the socket: look again every 10 s (lib/gamehud.js)
            const r = Proc.restartPlan({ fails: root.failures, since: root.since }, Date.now(), { base: 1000, cap: 16000, max: 5 });
            if (code !== 3) root.failures = r.fails;
            const n = H.listenerNext(code, r);
            root.listenerState = n.state;
            if (n.retryMs >= 0) { retry.interval = n.retryMs; retry.start(); }
        }
    }
    Timer { id: retry; onTriggered: if (root.cfg.enabled) listener.running = true }
    readonly property bool listen: cfg.enabled
    onListenChanged: { retry.stop(); failures = 0; listener.running = listen; }

    // ── following the focused game ─────────────────────────────────────────────────────────────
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
            root.hasSource = H.followed(root.sources, key, fpid, fpid > 0 ? focusComm.text().trim() : "");
            const s = key ? root.sources[key] : null;
            root.source = s ? { pid: s.pid, exe: s.exe } : null;
            root.stat = s && root.visible ? H.stats(s.frames, now) : null;
            root.act("tick");
        }
    }

    FileView { id: focusComm; blockLoading: true; printErrors: false }
    FileView { id: cpuinfo; path: "/proc/cpuinfo"; blockLoading: true; printErrors: false }

    // ── SysInfo while the HUD shows, at the HUD's beat ─────────────────────────────────────────
    property int held: 0
    property int heldMs: 0
    function hold(): void {
        if (held) { SysInfo.release(held); held = 0; }
        heldMs = cfg.periodMs;
        if (visible) held = SysInfo.acquireEvery(["cpu", "temp", "gpu", "vram", "ram", "power"], heldMs);
    }
    onVisibleChanged: hold()
    // only a new beat takes a new hold (letting go resets the power reading: two beats without it)
    Connections { target: root; function onCfgChanged() { if (root.held && root.cfg.periodMs !== root.heldMs) root.hold(); } }

    // ── the layer: its exclude list, whether it is installed, rebuilding it ────────────────────
    FileView {
        id: excludeFile
        path: Paths.configDir + "/fps-layer.exclude"
        atomicWrites: true
        printErrors: false
    }
    readonly property string excludeText: cfg.exclude.join("\n") + "\n"
    onExcludeTextChanged: excludeFile.setText(excludeText)
    Component.onCompleted: { excludeFile.setText(excludeText); check.running = true; listener.running = listen; }

    readonly property string buildScript: Quickshell.shellDir + "/scripts/fps-layer-build.sh"
    Process {
        id: check
        command: Proc.run([root.buildScript, "--check"])
        stdout: StdioCollector { onStreamFinished: root.layerState = text.trim() }
    }
    function rebuildLayer(): void { if (!building) { building = true; build.running = true; } }
    Process {
        id: build
        command: Proc.run([root.buildScript])
        stdout: StdioCollector { id: buildOut }
        onExited: code => {
            root.building = false;
            root.layerMessage = code === 5 ? buildOut.text.trim().replace(/^build failed: /, "") : "";
            if (code === 3) root.layerState = "noheaders";
            else if (code === 4) root.layerState = "nocompiler";
            else if (code === 5) root.layerState = "failed";
            else check.running = true;
        }
    }
}
