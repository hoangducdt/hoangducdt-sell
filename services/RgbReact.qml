pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import "../lib/rgbreact.js" as RR
import "../lib/rgb.js" as R
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property var set: RR.settings(Config.get("rgb.react", ({})))
    readonly property bool usable: Rgb.active && Rgb.status === "ready" && !Rgb.dark && RR.directDevices(Rgb.devices).length > 0
    readonly property string mode: !usable ? "off" : set.mode === "music" && !Cava.active ? "off" : set.mode
    readonly property bool recording: usable && set.recording && Recorder.recording
    property var flash: null
    property real lvl: 0
    property bool engaged: false
    property var last: null

    readonly property int tick: usable ? RR.tickMs({ mode, flash, recording }) : 0
    Timer { interval: Math.max(16, root.tick); running: root.tick > 0; repeat: true; triggeredOnStart: true; onTriggered: root.step() }

    function step(): void {
        const now = Date.now();
        if (flash && now - flash.at >= RR.FLASH_MS) flash = null;
        lvl = mode === "music" ? RR.level(Cava.values, lvl) : 0;
        const c = RR.frame({ now, mode, base: String(Theme.colors.m3primary), level: lvl,
                             temp: RR.hottest(SysInfo.cpuTemp, SysInfo.gpu?.temp ?? -1), flash, recording });
        if (!c) { release(true); return; }
        if (!engaged) { if (!mayEngage()) return; engage(); }
        if (RR.due(last, c, now, mode === "temp" && !flash && !recording ? 0 : 60)) {
            helper.write(RR.line(Rgb.devices, c) + "\n");
            last = { color: c, at: now };
        }
    }
    property int helperFails: 0
    property real helperSince: 0
    property real helperHeld: 0
    function mayEngage(): bool { return helperHeld >= 0 && Date.now() >= helperHeld; }
    function helperDied(): void {
        engaged = false;
        last = null;
        const r = Proc.restartPlan({ fails: helperFails, since: helperSince }, Date.now(), { base: 2000, cap: 60000, max: 6 });
        helperFails = r.fails;
        helperHeld = r.delay < 0 ? -1 : Date.now() + r.delay;
    }
    function engage(): void {
        engaged = true;
        helperSince = Date.now();
        last = null;
        const a = RR.directArgv(Rgb.devices);
        if (a && !direct.running) { direct.command = Proc.run(a); direct.running = true; }
        helper.running = true;
    }
    function release(restore: bool): void {
        if (!engaged) return;
        engaged = false;
        helper.running = false;
        last = null;
        if (restore) { Rgb.restore = true; Rgb.apply(); }
    }
    onUsableChanged: { helperFails = 0; helperHeld = 0; if (!usable) { flash = null; release(!Rgb.dark); } }
    onTickChanged: if (tick === 0) release(true)

    function flashWith(color: string): void { if (usable) flash = { at: Date.now(), color }; }
    Connections {
        target: Notifs
        function onShown(snap: var): void {
            if (root.set.notify) root.flashWith(snap?.urgency === 2 ? "#ff0000" : String(Theme.colors.m3primary));
        }
    }
    Connections {
        target: Gamepads
        function onBatteryLow(): void { if (root.set.padLow) root.flashWith("#ffa000"); }
    }

    readonly property bool wantMusic: usable && set.mode === "music"
    onWantMusicChanged: wantMusic ? Cava.acquire() : Cava.release()
    property int sysToken: 0
    readonly property bool wantTemp: usable && set.mode === "temp"
    onWantTempChanged: {
        if (wantTemp && !sysToken) sysToken = SysInfo.acquireEvery(["temp", "gpu"], 2000);
        else if (!wantTemp && sysToken) { SysInfo.release(sysToken); sysToken = 0; }
    }

    Process {
        id: direct
        stdout: StdioCollector { id: directOut }
        stderr: StdioCollector { id: directErr }
        onExited: code => { const e = R.applyResult(code, directOut.text + "\n" + directErr.text); if (e) Rgb.applyError = e; }
    }
    Process {
        id: helper
        stdinEnabled: true
        command: Proc.guarded(["python3", "-I", Quickshell.shellDir + "/scripts/rgb-direct.py"])
        onExited: code => { if (code !== 0 && root.engaged) root.helperDied(); }
    }
}
