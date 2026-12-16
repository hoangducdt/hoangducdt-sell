pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Pipewire
import "../lib/eq.js" as Q

// 10-band system equaliser. When enabled, a child `pipewire -c eq.conf` creates the
// "Equalizer (sell)" sink (filter-chain) feeding the real output, and it becomes the default
// sink. Gains change live through `pw-cli set-param`. Disabling restores the real output.
// The child dies with the shell (pdeathsig), so a crash never leaves a dangling sink.
// Mono (6.79) runs in the same sink: L + R mixed before the bands (flat while the EQ is off), so
// the sink is up while either is on (`active`) and only one virtual sink ever owns the default.
Singleton {
    id: root

    property bool enabled: false
    property bool mono: false
    readonly property bool active: enabled || mono
    property var gains: Q.PRESETS.Flat
    property string target: ""          // preferred output (saved); kept even while it is unplugged
    property string activeTarget: ""    // output the running EQ actually feeds
    property bool stateLoaded: false
    readonly property string preset: Q.presetFor(gains)
    readonly property var bands: Q.BANDS
    readonly property var presets: Q.PRESET_ORDER
    readonly property bool running: proc.running
    readonly property var node: PwLists.nodes.find(n => n.name === Q.NODE) ?? null
    readonly property string confPath: Paths.cacheDir + "/eq.conf"

    function realSinks(): var {
        return PwLists.nodes.filter(n => n.audio && n.isSink && !n.isStream && Q.isHardwareSink(n));   // (read in bindings: 4.17)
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
        sync();   // (already running for mono: the gains are pushed live)
    }
    function setMono(on: bool): void {
        if (on === mono) return;
        if (on && !enabled) target = bestTarget() || target;
        mono = on;
        save();
        if (proc.running) restart(); else sync();   // the graph changes: rebuilt
    }
    // the gains the sink runs with: flat while only mono is on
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
    // Output device chosen in Settings while the EQ is on: feed that device instead.
    // Virtual sinks are refused (their output would follow the default sink = the EQ → loop).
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
    // the running EQ feeds another device without being rebuilt (a rebuild drops the EQ sink for a
    // moment and players pause); false when it can't (not running yet → a normal (re)start)
    function moveLive(name: string): bool {
        if (!proc.running) return false;
        const out = Pipewire.nodes.values.find(n => n.name === Q.OUT);
        const args = Q.moveArgs(out?.id, name);
        if (!args) return false;
        if (mover.running) mover.queued = args; else { mover.command = args; mover.running = true; }
        activeTarget = name;
        return true;
    }

    // Reconcile the child process with the wanted state. Called after every change and
    // after every exit, so quick on/off/retarget sequences always settle correctly.
    property bool expectExit: false     // we asked the child to stop (stop or restart)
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
        // Preferred device if present, else the best current one; never our own sink.
        const eff = realSinks().some(n => n.name === target) ? target : bestTarget();
        if (!Q.isSafeTarget(eff)) { console.warn("Equalizer: no usable output device yet"); return; }  // retried on sinkCount change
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
    // Give the output back to the real device — only if the EQ is still the default
    // (never override a newer choice made elsewhere, e.g. pavucontrol).
    function restoreDefault(): void {
        if (Pipewire.defaultAudioSink && Pipewire.defaultAudioSink.name !== Q.NODE) return;
        const real = Pipewire.nodes.values.find(n => n.name === activeTarget) ?? Pipewire.nodes.values.find(n => n.name === target) ?? realSinks()[0];
        if (real) Pipewire.preferredDefaultAudioSink = real;
    }

    readonly property bool pwReady: Pipewire.ready
    onPwReadyChanged: sync()

    // Once our sink appears, make it the default output and apply gains changed meanwhile.
    onNodeChanged: if (node && active) {
        Pipewire.preferredDefaultAudioSink = node;
        push.restart();
    }
    // Output unplugged while running: rebuild towards the best remaining device.
    // Device list changes: unplugged active output → rebuild towards the best remaining one;
    // preferred output (re)appears or the first device shows up → (re)start on it.
    readonly property var sinkNames: realSinks().map(n => n.name)
    onSinkNamesChanged: {
        if (!active) return;
        if (!proc.running) { sync(); return; }
        const activeGone = sinkNames.indexOf(activeTarget) < 0;
        const preferredBack = target !== activeTarget && sinkNames.indexOf(target) >= 0;
        // (moved live when possible: playback goes on)
        if (activeGone || preferredBack) { if (!moveLive(preferredBack ? target : bestTarget())) restart(); }
    }

    Process {
        id: mover
        property var queued: null     // a newer move asked while one runs: sent next, never dropped
        onExited: code => {
            if (queued) { command = queued; queued = null; running = true; return; }
            if (code !== 0) { console.warn("Equalizer: live move failed, rebuilding"); root.restart(); }
        }
    }

    FileView {
        id: confFile
        path: root.confPath
        preload: false   // write-only
        atomicWrites: true
        blockWrites: true
    }

    Process {
        id: proc
        command: ["setpriv", "--pdeathsig", "KILL", "pipewire", "-c", root.confPath]
        onExited: code => {
            const expected = root.expectExit;
            root.expectExit = false;
            // Unexpected exit while on: fall back to the real output and turn the EQ / mono off.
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

    // Persistent state
    FileView {
        id: stateFile
        path: Paths.stateDir + "/eq.json"
        atomicWrites: true
        printErrors: false       // none yet on a fresh install: the defaults, no warning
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
