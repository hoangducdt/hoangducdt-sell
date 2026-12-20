pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import "../lib/rgbreact.js" as RR
import "../lib/rgb.js" as R
import "../lib/proc.js" as Proc

// 6.152: RGB lights that react (docs/6.152-rgb-reactive.md; Settings → Đèn RGB → Phản ứng): to the music
// (Cava, the theme's main colour brighter with the sound), to the hotter of CPU / GPU (green → red), a flash
// on a notification / a gamepad's battery running low, a red pulse while recording. While something reacts,
// the Direct devices are streamed to through one connection (scripts/rgb-direct.py) and services/Rgb.qml
// holds back its own settings; when nothing does any more, those are set back. Lock / sleep (Rgb.dark) win.
Singleton {
    id: root

    readonly property var set: RR.settings(Config.get("rgb.react", ({})))
    readonly property bool usable: Rgb.active && Rgb.status === "ready" && !Rgb.dark && RR.directDevices(Rgb.devices).length > 0
    readonly property string mode: !usable ? "off" : set.mode === "music" && !Cava.active ? "off" : set.mode
    readonly property bool recording: usable && set.recording && Recorder.recording
    property var flash: null              // { at, color } — three flashes
    property real lvl: 0
    property bool engaged: false          // streaming: the devices in Direct, Rgb's settings held back
    property var last: null               // { color, at } last sent

    readonly property int tick: usable ? RR.tickMs({ mode, flash, recording }) : 0
    Timer { interval: Math.max(16, root.tick); running: root.tick > 0; repeat: true; triggeredOnStart: true; onTriggered: root.step() }

    function step(): void {
        const now = Date.now();
        if (flash && now - flash.at >= RR.FLASH_MS) flash = null;
        lvl = mode === "music" ? RR.level(Cava.values, lvl) : 0;
        const c = RR.frame({ now, mode, base: String(Theme.colors.m3primary), level: lvl,
                             temp: RR.hottest(SysInfo.cpuTemp, SysInfo.gpu?.temp ?? -1), flash, recording });
        if (!c) { release(true); return; }
        if (!engaged) engage();
        if (RR.due(last, c, now, mode === "temp" && !flash && !recording ? 0 : 60)) {
            helper.write(RR.line(Rgb.devices, c) + "\n");
            last = { color: c, at: now };
        }
    }
    function engage(): void {
        engaged = true;
        last = null;
        const a = RR.directArgv(Rgb.devices);
        if (a && !direct.running) { direct.command = Proc.run(a); direct.running = true; }
        helper.running = true;
    }
    // stop streaming; give the lights back to their own settings (not when going dark: Rgb sets them off)
    function release(restore: bool): void {
        if (!engaged) return;
        engaged = false;
        helper.running = false;
        last = null;
        if (restore) { Rgb.restore = true; Rgb.apply(); }
    }
    onUsableChanged: if (!usable) { flash = null; release(!Rgb.dark); }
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

    // Cava / the temperatures only while their mode is on
    readonly property bool wantMusic: usable && set.mode === "music"
    onWantMusicChanged: wantMusic ? Cava.acquire() : Cava.release()
    property int sysToken: 0
    readonly property bool wantTemp: usable && set.mode === "temp"
    onWantTempChanged: {
        if (wantTemp && !sysToken) sysToken = SysInfo.acquireEvery(["temp", "gpu"], 2000);
        else if (!wantTemp && sysToken) { SysInfo.release(sysToken); sysToken = 0; }
    }

    Process {   // (the devices to Direct mode: failed, Settings says so like a setting that failed)
        id: direct
        stderr: StdioCollector { id: directErr }
        onExited: code => { const e = R.applyResult(code, directErr.text); if (e) Rgb.applyError = e; }
    }
    Process {
        id: helper
        stdinEnabled: true
        command: Proc.guarded(["python3", Quickshell.shellDir + "/scripts/rgb-direct.py"])
        onExited: code => { if (code !== 0 && root.engaged) { root.engaged = false; root.last = null; } }   // (no server: the next frame tries again)
    }
}
