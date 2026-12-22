pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.Pipewire
import qs.components
import "../lib/micclean.js" as M
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property bool enabled: false
    property string target: ""
    property string prev: ""
    property string activeTarget: ""
    property string error: ""
    property bool stateLoaded: false
    property bool asserted: false
    property bool expectExit: false
    property real startedAt: 0
    readonly property bool running: proc.running
    readonly property string nodeName: M.NODE
    readonly property string confPath: Paths.cacheDir + "/mic-clean.conf"
    readonly property string testFile: Paths.runtimeDir + "/hoangducdt-mic-test.wav"

    readonly property var sources: PwLists.nodes.filter(n => n.audio && !n.isSink && !n.isStream && M.isHardwareSource(n))
    readonly property var sourceNames: sources.map(n => n.name)
    readonly property var node: PwLists.nodes.find(n => n.name === M.NODE) ?? null
    readonly property var hardware: enabled && running ? (sources.find(n => n.name === activeTarget) ?? null) : null
    readonly property string chosenName: Pipewire.preferredDefaultAudioSource?.name ?? ""
    readonly property string defaultName: Pipewire.defaultAudioSource?.name ?? ""
    readonly property string sourceName: hardware ? hardware.name : defaultName
    readonly property bool usable: enabled || sources.length > 0

    function setEnabled(on: bool): void {
        if (on === enabled) return;
        error = "";
        if (!on) { leaveTo(prev); return; }
        prev = chosenName === M.NODE ? "" : chosenName;
        target = M.pickTarget(sourceNames, defaultName, target);
        enabled = true;
        save();
        sync();
    }
    function select(n: var): void {
        if (!n || n.name === M.NODE) return;
        if (!enabled) { Pipewire.preferredDefaultAudioSource = n; return; }
        if (!M.isHardwareSource(n)) { leaveTo(n.name); return; }
        target = n.name;
        prev = n.name;
        save();
        if (proc.running && n.name !== activeTarget) move(n.name);
    }
    function leaveTo(name: string): void {
        prev = name;
        enabled = false;
        asserted = false;
        save();
        setDefault(name);
        sync();
    }

    onChosenNameChanged: {
        if (chosenName === M.NODE) asserted = true;
        else if (enabled && M.userOverrode(asserted, chosenName)) leaveTo(chosenName);
    }
    onNodeChanged: if (node && enabled) setDefault(M.NODE)
    onSourceNamesChanged: {
        if (!enabled) return;
        if (!proc.running) { sync(); return; }
        const next = M.sourcesChanged({ names: sourceNames, active: activeTarget, wanted: target, current: defaultName });
        if (next) move(next);
    }
    readonly property bool pwReady: Pipewire.ready
    onPwReadyChanged: sync()

    function sync(): void {
        const want = enabled && stateLoaded && pwReady;
        if (want && !proc.running) start();
        else if (!want && proc.running && !expectExit) {
            expectExit = true;
            proc.running = false;
        }
    }
    function start(): void {
        const to = M.pickTarget(sourceNames, target, defaultName);
        if (!to || again.running) return;
        activeTarget = to;
        confFile.setText(M.conf(to));
        startedAt = Date.now();
        proc.running = true;
    }
    function move(name: string): void {
        const args = M.moveArgs(PwLists.nodes.find(n => n.name === M.CAPTURE)?.id, name);
        activeTarget = name;
        if (args) mover.ask(args);
        else { expectExit = true; proc.running = false; }
    }
    function setDefault(name: string): void { defaulter.ask(M.defaultArgs(name)); }

    QueuedProcess {
        id: mover
        onExited: code => {
            if (code === 0 || !proc.running) return;
            console.warn("MicClean: live move failed, rebuilding");
            root.expectExit = true;
            proc.running = false;
        }
    }
    QueuedProcess {
        id: defaulter
        onExited: code => { if (code !== 0) root.error = I18n.tr("Không đặt được micro mặc định (pw-metadata, mã %1)").arg(code); }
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
            root.asserted = false;
            if (!expected && root.enabled) {
                if (Date.now() - root.startedAt > 10000) { again.restart(); return; }
                console.warn("MicClean: pipewire echo-cancel exited (" + code + "), disabling");
                root.error = I18n.tr("Không chạy được bộ khử ồn của PipeWire (mã %1)").arg(code);
                root.leaveTo(root.prev);
            }
            root.sync();
        }
    }
    Timer { id: again; interval: 2000; onTriggered: root.sync() }

    readonly property string testing: tester.running ? tester.phase : ""
    function test(): void {
        if (tester.running) { tester.signal(15); return; }
        error = "";
        tester.phase = "record";
        tester.running = true;
    }
    Process {
        id: tester
        property string phase: ""
        command: Proc.guarded(["sh", "-c", M.TEST_SH, "sh", root.testFile, root.enabled ? M.NODE : root.defaultName, String(M.TEST_SECONDS)])
        stdout: SplitParser { onRead: l => { if (l === "play") tester.phase = "play"; } }
        onExited: code => {
            if (code === 3) root.error = I18n.tr("Nghe thử: không ghi được từ micro");
            else if (code === 4) root.error = I18n.tr("Nghe thử: không phát lại được");
        }
    }

    FileView {
        id: stateFile
        path: Paths.stateDir + "/mic-clean.json"
        atomicWrites: true
        printErrors: false
        onLoaded: {
            const d = M.parseState(text());
            root.target = d.target;
            root.prev = d.prev;
            root.enabled = d.enabled;
            root.stateLoaded = true;
            root.sync();
        }
        onLoadFailed: { root.stateLoaded = true; root.sync(); }
    }
    function save(): void {
        if (stateLoaded) stateFile.setText(JSON.stringify({ enabled: enabled, target: target, prev: prev }));
    }
}
