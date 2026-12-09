pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/gamehud.js" as H
import "../lib/proc.js" as Proc

// The Game HUD's numbers (5.72, docs/5.72-game-hud.md): frametimes from the Vulkan layer
// (native/fps-layer, over ~/.local/state/hoangducdt/fps.sock — under HOME: Steam's container shares
// home, not the runtime dir), hardware from SysInfo while the HUD shows, and whether it shows.
Singleton {
    id: root

    readonly property var cfg: H.settings(Config.get("gameHud", ({})))
    property var forced: null          // a hand choice (toggle / IPC / bind): true | false | null
    property var sources: ({})         // lib/gamehud.js feed
    property string sourceKey: ""
    readonly property bool hasSource: sourceKey !== ""
    readonly property bool visible: H.shown({ enabled: cfg.enabled, auto: cfg.auto, forced: forced, gameMode: GameMode.active, hasSource: hasSource })
    property var stat: null            // lib/gamehud.js stats of the followed game, null without one
    property var source: null          // { pid, exe }
    property string layerState: ""     // ok | stale | missing | noheaders | "" (not checked yet)
    property bool building: false

    // hardware: missing values -1
    readonly property var hw: {
        const g = SysInfo.gpu, m = SysInfo.mem;
        return { gpuUse: g ? g.usage * 100 : -1, gpuTemp: g && g.temp > 0 ? g.temp : -1, gpuPower: g && g.power >= 0 ? g.power : -1,
                 vramUsed: g && g.memTotal > 0 ? g.memUsed : -1, vramTotal: g && g.memTotal > 0 ? g.memTotal : -1,
                 cpuUse: SysInfo.users > 0 ? SysInfo.cpu * 100 : -1, cpuTemp: SysInfo.cpuTemp, cpuPower: SysInfo.cpuPower,
                 ramUsed: m.total > 0 ? m.used / 1048576 : -1, ramTotal: m.total > 0 ? m.total / 1048576 : -1, gpuName: g ? g.name : "" };
    }

    function act(a: string): void { forced = H.forcedAfter(a, forced, visible, { gameMode: GameMode.active, hasSource: hasSource }); }
    function toggle(): void { act("toggle"); }
    function on(): void { act("on"); }
    function off(): void { act("off"); }
    // start the numbers over (AVG / 1 % / 0.1 % low over what comes next — a benchmark run)
    function reset(): void { sources = ({}); sourceKey = ""; stat = null; }
    function measure(): var { const s = sourceKey ? sources[sourceKey] : null; return s ? H.stats(s.frames, Date.now()) : null; }

    function ingest(line: string): void {
        const r = H.parseLine(line);
        if (r) H.feed(sources, r, Date.now());   // in place: the Timer below reads it
    }

    // ── the socket the layer connects to ───────────────────────────────────────────────────────
    readonly property string sockDir: Paths.home + "/.local/state/hoangducdt"
    property bool dirReady: false
    Process {
        running: root.cfg.enabled && !root.dirReady
        // a socket left by a crashed shell would make listening fail: removed first
        command: ["sh", "-c", 'mkdir -p "$1" && rm -f "$1/fps.sock"', "sh", root.sockDir]
        onExited: code => root.dirReady = code === 0
    }
    SocketServer {
        active: root.cfg.enabled && root.dirReady
        path: root.sockDir + "/fps.sock"
        handler: Socket {
            parser: SplitParser { onRead: line => root.ingest(line) }
        }
    }

    // ── following the focused game ─────────────────────────────────────────────────────────────
    Timer {
        interval: root.cfg.periodMs
        running: root.cfg.enabled
        repeat: true
        onTriggered: {
            const now = Date.now();
            root.sources = H.expire(root.sources, now);
            const key = H.pickSource(root.sources, Niri.focusedWindow?.pid ?? 0, now);
            root.sourceKey = key;
            const s = key ? root.sources[key] : null;
            root.source = s ? { pid: s.pid, exe: s.exe } : null;
            root.stat = s && root.visible ? H.stats(s.frames, now) : null;
            root.act("tick");
        }
    }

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
    Component.onCompleted: { excludeFile.setText(excludeText); check.running = true; }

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
            if (code === 3) root.layerState = "noheaders";
            else check.running = true;
        }
    }
}
