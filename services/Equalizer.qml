pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Pipewire
import "../lib/eq.js" as Q

Singleton {
    id: root

    property bool enabled: false
    property bool mono: false
    readonly property bool active: enabled || mono
    property var gains: Q.PRESETS.Flat
    property string target: ""
    property string activeTarget: ""
    property bool stateLoaded: false
    readonly property string preset: Q.presetFor(gains)
    readonly property var bands: Q.BANDS
    readonly property var presets: Q.PRESET_ORDER
    readonly property bool running: proc.running
    readonly property var node: PwLists.nodes.find(n => n.name === Q.NODE) ?? null
    readonly property string confPath: Paths.cacheDir + "/eq.conf"

    function realSinks(): var {
        return PwLists.nodes.filter(n => n.audio && n.isSink && !n.isStream && Q.isHardwareSink(n));
    }
    function bestTarget(): string {
        const sinks = realSinks();
        const cur = Pipewire.defaultAudioSink;
        if (cur && sinks.indexOf(cur) >= 0) return cur.name;
        return sinks[0]?.name ?? "";
    }
    function setEnabled(on: bool): void {
        if (on === enabled) return;
        if (on && !mono) target = bestTarget() || target;
        enabled = on;
        save();
        sync();
    }
    function setMono(on: bool): void {
        if (on === mono) return;
        if (on && !enabled) target = bestTarget() || target;
        mono = on;
        save();
        if (proc.running) restart(); else sync();
    }
    readonly property var liveGains: enabled ? gains : Q.PRESETS.Flat
    onLiveGainsChanged: push.restart()
    function setGain(i: int, db: real): void {
        const g = gains.slice();
        g[i] = db;
        gains = Q.clampGains(g);
        push.restart();
        saveLater.restart();
    }
    function applyPreset(name: string): void {
        if (!Q.PRESETS[name]) return;
        gains = Q.PRESETS[name].slice();
        push.restart();
        save();
    }
    function retarget(name: string): void {
        if (name === target) return;
        if (!realSinks().some(n => n.name === name)) {
            console.warn("Equalizer: " + name + " is not a hardware output, ignoring");
            return;
        }
        target = name;
        save();
        if (active && !moveLive(name)) restart();
    }
    function moveLive(name: string): bool {
        if (!proc.running) return false;
        const out = Pipewire.nodes.values.find(n => n.name === Q.OUT);
        const args = Q.moveArgs(out?.id, name);
        if (!args) return false;
        if (mover.running) mover.queued = args; else { mover.command = args; mover.running = true; }
        activeTarget = name;
        return true;
    }

    property bool expectExit: false
    function sync(): void {
        const want = active && stateLoaded && Pipewire.ready;
        if (want && !proc.running) start();
        else if (!want && proc.running && !expectExit) {
            expectExit = true;
            restoreDefault();
            proc.running = false;
        }
    }
    function start(): void {
        if (!active) return;
        const eff = realSinks().some(n => n.name === target) ? target : bestTarget();
        if (!Q.isSafeTarget(eff)) { console.warn("Equalizer: no usable output device yet"); return; }
        activeTarget = eff;
        confFile.setText(Q.conf(liveGains, eff, mono));
        proc.running = true;
    }
    function restart(): void {
        if (proc.running) {
            if (!expectExit) { expectExit = true; proc.running = false; }
        } else {
            sync();
        }
    }
    function restoreDefault(): void {
        if (Pipewire.defaultAudioSink && Pipewire.defaultAudioSink.name !== Q.NODE) return;
        const real = Pipewire.nodes.values.find(n => n.name === activeTarget) ?? Pipewire.nodes.values.find(n => n.name === target) ?? realSinks()[0];
        if (real) Pipewire.preferredDefaultAudioSink = real;
    }

    readonly property bool pwReady: Pipewire.ready
    onPwReadyChanged: sync()

    onNodeChanged: if (node && active) {
        Pipewire.preferredDefaultAudioSink = node;
        push.restart();
    }
    readonly property var sinkNames: realSinks().map(n => n.name)
    onSinkNamesChanged: {
        if (!active) return;
        if (!proc.running) { sync(); return; }
        const activeGone = sinkNames.indexOf(activeTarget) < 0;
        const preferredBack = target !== activeTarget && sinkNames.indexOf(target) >= 0;
        if (activeGone || preferredBack) { if (!moveLive(preferredBack ? target : bestTarget())) restart(); }
    }

    Process {
        id: mover
        property var queued: null
        onExited: code => {
            if (queued) { command = queued; queued = null; running = true; return; }
            if (code !== 0) { console.warn("Equalizer: live move failed, rebuilding"); root.restart(); }
        }
    }

    FileView {
        id: confFile
        path: root.confPath
        preload: false
        atomicWrites: true
        blockWrites: true
    }

    Process {
        id: proc
        command: ["setpriv", "--pdeathsig", "KILL", "pipewire", "-c", root.confPath]
        onExited: code => {
            const expected = root.expectExit;
            root.expectExit = false;
            if (!expected && root.active) {
                console.warn("Equalizer: pipewire filter-chain exited (" + code + "), disabling");
                root.restoreDefault();
                root.enabled = false;
                root.mono = false;
                root.save();
            }
            root.sync();
        }
    }
    Process {
        id: setParam
    }
    Timer {
        id: push
        interval: 60
        onTriggered: {
            if (!root.node || !proc.running) return;
            if (setParam.running) { push.restart(); return; }
            setParam.command = ["pw-cli", "set-param", String(root.node.id), "Props", Q.paramsArg(root.liveGains)];
            setParam.running = true;
        }
    }

    FileView {
        id: stateFile
        path: Paths.stateDir + "/eq.json"
        atomicWrites: true
        printErrors: false
        onLoaded: {
            try {
                const d = JSON.parse(text());
                root.gains = Q.clampGains(d.gains);
                root.target = typeof d.target === "string" ? d.target : "";
                root.enabled = !!d.enabled;
                root.mono = !!d.mono;
            } catch (e) { console.warn("Equalizer: bad eq.json, ignoring"); }
            root.stateLoaded = true;
            root.sync();
        }
        onLoadFailed: { root.stateLoaded = true; root.sync(); }
    }
    Timer { id: saveLater; interval: 600; onTriggered: root.save() }
    function save(): void {
        if (!stateLoaded) return;
        stateFile.setText(JSON.stringify({ enabled: enabled, mono: mono, gains: gains, target: target }));
    }
}
