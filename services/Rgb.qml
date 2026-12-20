pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import "../lib/rgb.js" as R
import "../lib/proc.js" as Proc

// 6.143.1: RGB / ARGB lighting through OpenRGB (docs/6.143.1-rgb-backend.md). Off until turned on in
// Settings (OpenRGB probes the i2c / SMBus buses when it starts). Then the shell runs OpenRGB's server
// (it dies with the shell; port 6742) — or uses one already listening there, the OpenRGB app's own — reads
// the devices once it has detected them, and sets every device that has a saved setting; each call is
// a client call (~50 ms) instead of a new detection (~8 s).
Singleton {
    id: root

    property bool installed: false
    readonly property bool enabled: Config.get("rgb.enabled", false)
    readonly property bool followTheme: Config.get("rgb.followTheme", false)
    readonly property bool offOnLock: Config.get("rgb.offOnLock", false)
    readonly property bool offOnSleep: Config.get("rgb.offOnSleep", true)
    // (by its text: any Config.set re-evaluates Config.get and hands back a new object — audit 10 R5)
    readonly property string savedKey: JSON.stringify(Config.get("rgb.devices", ({})))
    readonly property var saved: JSON.parse(savedKey)
    readonly property bool active: enabled && installed
    property var devices: []          // lib/rgb.js parseDevices
    property string status: "idle"    // idle | starting | ready | none (no device) | error
    property string applyError: ""    // the last setting of the lights that failed (R.applyResult), "" once one works
    property bool asleep: false       // between logind's PrepareForSleep true and false (modules/lock/Lock.qml)
    readonly property bool dark: R.wantDark({ locked: ShellState.locked, offOnLock, asleep, offOnSleep })
    property bool restore: false      // after dark: devices with no setting go back to the mode they had
    onDarkChanged: { restore = !dark; apply(); }
    // logind: the machine goes to sleep / wakes up. On waking, set everything again (USB devices lose
    // what was set while they had no power)
    function sleeping(on: bool): void {
        if (asleep === on) { if (!on) apply(); return; }
        asleep = on;
        if (!on && !dark) apply();
    }

    function setDevice(key: string, setting: var): void {
        const next = Object.assign({}, saved);
        if (setting) next[key] = setting; else delete next[key];
        Config.set("rgb.devices", next);
    }
    // the same effect on every device, under its own name for it (lib/rgb.js allSettings: one with
    // nothing like it is left as it is)
    function setAll(setting: var): void { Config.set("rgb.devices", R.allSettings(devices, saved, setting)); }
    function rescan(): void { if (active) { status = "starting"; devices = []; lister.tries = 0; lister.running = true; } }
    function apply(): void { if (active && devices.length) applyLater.restart(); }

    function recheck(): void { probe.running = true; }
    Process {
        id: probe
        running: true
        command: Proc.haveArgv(["openrgb"])
        stdout: StdioCollector { onStreamFinished: root.installed = !!Proc.present(text).openrgb }
    }
    onActiveChanged: {
        if (active) { status = "starting"; server.running = true; firstList.restart(); }
        else { server.running = false; firstList.stop(); devices = []; status = "idle"; }
    }
    // the server; when it cannot listen (the OpenRGB app already serves the port) it ends at once and
    // the client calls go to that one
    Process {
        id: server
        command: Proc.guarded(["openrgb", "--server", "--noautoconnect"])
    }
    // OpenRGB detects for ~8–30 s (i2c first, then USB / HID) and answers with what it has so far: read
    // until two reads in a row give the same number of devices (at most 8 reads)
    Timer { id: firstList; interval: 9000; onTriggered: root.rescan() }
    Process {
        id: lister
        property int tries: 0
        command: Proc.run(R.listArgv())
        stdout: StdioCollector {
            onStreamFinished: {
                const devs = R.parseDevices(text);
                const settled = devs.length > 0 && devs.length === root.devices.length;
                root.devices = devs;                  // (the modes they are in now, for withCurrent)
                if (!settled) root.apply();
                if (!settled && ++lister.tries < 8) { retryList.restart(); return; }
                root.status = devs.length ? "ready" : "none";
            }
        }
        onExited: code => { if (code === 127) root.status = "error"; }
    }
    Timer { id: retryList; interval: 5000; onTriggered: lister.running = true }

    Timer {
        id: applyLater
        interval: 150
        onTriggered: {
            if (RgbReact.engaged && !root.dark) return;   // (6.152: reacting — set back when it stops)
            const own = R.overAll(root.devices, root.saved, GameProfiles.rgb);   // (6.147: a game's profile over them)
            const settings = root.restore ? R.withCurrent(root.devices, own) : own;
            const argv = root.dark ? R.offArgv(root.devices)
                : R.applyArgv(root.devices, settings, root.followTheme ? String(Theme.colors.m3primary) : "");
            if (!argv) { root.restore = false; return; }
            if (applier.running) { applyLater.restart(); return; }   // (restore kept for that next try)
            root.restore = false;
            applier.command = Proc.run(argv);
            applier.running = true;
        }
    }
    Process {
        id: applier
        stderr: StdioCollector { id: applierErr }
        onExited: code => root.applyError = R.applyResult(code, applierErr.text)
    }

    onSavedKeyChanged: apply()
    onFollowThemeChanged: apply()
    // a game with an RGB profile opens / closes: set it, or back (devices with no setting of their own
    // go back to the mode they were in)
    readonly property string profileKey: JSON.stringify(GameProfiles.rgb)
    onProfileKeyChanged: { restore = GameProfiles.rgb === null; apply(); }
    readonly property color themeColor: Theme.colors.m3primary
    onThemeColorChanged: if (followTheme) apply()
}
