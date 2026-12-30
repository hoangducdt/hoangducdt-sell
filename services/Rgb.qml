pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import "../lib/rgb.js" as R
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property bool installed: false
    readonly property bool enabled: Config.get("rgb.enabled", false)
    readonly property bool followTheme: Config.get("rgb.followTheme", false)
    readonly property bool offOnLock: Config.get("rgb.offOnLock", false)
    readonly property bool offOnSleep: Config.get("rgb.offOnSleep", true)
    readonly property string savedKey: JSON.stringify(Config.get("rgb.devices", ({})))
    readonly property var saved: JSON.parse(savedKey)
    readonly property bool active: enabled && installed
    property var devices: []
    property string status: "idle"
    property string applyError: ""
    property bool asleep: false
    readonly property bool dark: R.wantDark({ locked: ShellState.locked, offOnLock, asleep, offOnSleep })
    property bool restore: false
    onDarkChanged: { restore = !dark; apply(); }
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
        if (active) { status = "starting"; serverFails = 0; serverSince = Date.now(); server.running = true; firstList.restart(); }
        else { serverAgain.stop(); server.running = false; firstList.stop(); applyLater.stop(); steps = []; stepAt = 0; devices = []; status = "idle"; }
    }
    property int serverFails: 0
    property real serverSince: 0
    function serverDied(): void {
        const r = Proc.restartPlan({ fails: serverFails, since: serverSince }, Date.now(), { base: 5000, cap: 300000, max: 5 });
        serverFails = r.fails;
        if (r.delay >= 0) { serverAgain.interval = r.delay; serverAgain.restart(); }
        rescan();
    }
    Timer { id: serverAgain; onTriggered: if (root.active && !server.running) { root.serverSince = Date.now(); server.running = true; root.rescan(); } }
    Process {
        id: server
        command: Proc.guarded(["openrgb", "--server", "--noautoconnect"])
        onExited: if (root.active) root.serverDied()
    }
    Timer { id: firstList; interval: 9000; onTriggered: root.rescan() }
    Process {
        id: lister
        property int tries: 0
        command: Proc.run(R.listArgv())
        stdout: StdioCollector {
            onStreamFinished: {
                const devs = R.parseDevices(text);
                const settled = devs.length > 0 && devs.length === root.devices.length;
                root.devices = devs;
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
            if (RgbReact.engaged && !root.dark) return;
            const own = R.overAll(root.devices, root.saved, GameProfiles.rgb);
            const settings = root.restore ? R.withCurrent(root.devices, own) : own;
            const theme = root.followTheme ? String(Theme.colors.m3primary) : "";
            const steps = root.stepsFor(root.dark, settings, theme);
            if (!steps) { root.restore = false; return; }
            if (applier.running) { applyLater.restart(); return; }
            root.restore = false;
            root.stepDark = root.dark;
            root.stepSettings = settings;
            root.stepTheme = theme;
            root.steps = steps;
            root.stepAt = 0;
            root.stepRetried = false;
            root.applyError = "";
            root.runStep();
        }
    }
    property var colorNeed: ({})
    property var steps: []
    property int stepAt: 0
    property bool stepRetried: false
    property bool stepDark: false
    property var stepSettings: ({})
    function stepsFor(dark: bool, settings: var, theme: string): var {
        return dark ? R.offSteps(devices, colorNeed) : R.applySteps(devices, settings, theme, colorNeed);
    }
    property string stepTheme: ""
    function runStep(): void {
        applier.command = Proc.run(steps[stepAt].argv);
        applier.running = true;
    }
    function stepDone(code: int, err: string): void {
        if (!active) { steps = []; return; }
        const step = steps[stepAt];
        const range = R.colorRange(err);
        if (step && step.key && range && !stepRetried) {
            const need = Object.assign({}, colorNeed);
            need[R.needKey(step.key, step.mode)] = range;
            colorNeed = need;
            stepRetried = true;
            steps = stepsFor(stepDark, stepSettings, stepTheme) || [];
            if (stepAt < steps.length) { runStep(); return; }
        }
        const e = R.applyResult(code, err);
        if (e && !applyError) applyError = e;
        stepRetried = false;
        if (++stepAt < steps.length) runStep();
    }
    Process {
        id: applier
        stdout: StdioCollector { id: applierOut }
        stderr: StdioCollector { id: applierErr }
        onExited: code => root.stepDone(code, applierOut.text + "\n" + applierErr.text)
    }

    onSavedKeyChanged: apply()
    onFollowThemeChanged: apply()
    readonly property string profileKey: JSON.stringify(GameProfiles.rgb)
    onProfileKeyChanged: { restore = GameProfiles.rgb === null; apply(); }
    readonly property color themeColor: Theme.colors.m3primary
    onThemeColorChanged: if (followTheme) apply()
}
