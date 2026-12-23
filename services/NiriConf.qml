pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/niriconf.js" as N
import "../lib/kdl.js" as Kdl
import "../lib/binds.js" as Binds
import "../lib/winrules.js" as R
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string dir: Paths.configHome + "/niri"
    readonly property var inputCfg: Config.get("niri.input", ({}))
    readonly property var layoutCfg: Config.get("niri.layout", ({}))
    property var included: ({})
    readonly property var files: ["sell-input.kdl", "sell-layout.kdl", "sell-colors.kdl", "sell-outputs.kdl", "sell-binds.kdl"]

    function set(path: string, value: var): void { Config.set("niri." + path, value); }

    readonly property var userFlags: N.userFlags(userKdl, Kdl.parse)
    function flag(key: string): var { return N.flagState(key, Config.get("niri." + key, undefined), root.userFlags[key]); }
    function setFlag(key: string, on: bool): void { set(key, N.flagValue(key, on, root.userFlags[key])); }
    function flagFiles(key: string): var {
        return Object.keys(NiriCfg.files).filter(k => N.userFlags(NiriCfg.text(k), Kdl.parse)[key] === true).map(k => NiriCfg.files[k]);
    }
    function stripUserFlag(key: string): void {
        set(key, null);
        for (const k of Object.keys(NiriCfg.files))
            if (N.userFlags(NiriCfg.text(k), Kdl.parse)[key] === true) NiriCfg.edit(k, t => N.stripFlag(t, key, Kdl));
    }
    Connections { target: NiriCfg; function onJobDone(key: string): void { userBindsProc.running = true; } }
    Connections { target: NiriBinds; function onJobDone(key: string): void { userBindsProc.running = true; } }
    function includeLines(): string { return files.map(f => 'include "' + f + '"').join("\n"); }
    function copyIncludes(): void {
        Quickshell.execDetached(["sh", "-c", 'for f in "$@"; do [ -f "$0/$f" ] || printf "// sell: no overrides yet\\n" > "$0/$f"; done; printf "%s\\n" "$(for f in "$@"; do printf "include \\"%s\\"\\n" "$f"; done)" | wl-copy',
                                 root.dir].concat(root.files));
    }
    function checkIncludes(): void { incCheck.running = true; userBindsProc.running = true; }
    property string addResult: ""
    function addIncludes(): void { adder.running = true; }
    Process {
        id: adder
        command: [Quickshell.shellDir + "/scripts/niri-include.sh"]
        stdout: StdioCollector { onStreamFinished: root.addResult = text.trim() }
        onExited: root.checkIncludes()
    }

    property string createError: ""
    function createCfg(key: string): void {
        if (maker.running) return;
        createError = "";
        maker.key = key;
        maker.command = [Quickshell.shellDir + "/scripts/niri-include.sh", "--cfg", NiriCfg.files[key]];
        maker.running = true;
    }
    Process {
        id: maker
        property string key: ""
        stdout: StdioCollector { id: made }
        onExited: code => { if (code !== 0) root.createError = made.text.trim() || "niri-include.sh: " + code; NiriCfg.load(key); }
    }

    readonly property bool touched: Config.get("niri", null) !== null
    readonly property string inputText: N.inputKdl(inputCfg) || "// sell: no input overrides\n"
    property var radiusExclude: []
    FileView {
        path: root.dir + "/cfg/rules.kdl"
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: { try { root.radiusExclude = R.shapeExcludes(R.parse(text(), Kdl.parse)); } catch (e) { root.radiusExclude = []; } }
    }
    readonly property string layoutText: N.layoutKdl(Object.assign({ hotCornersOff: true }, layoutCfg, { radiusExclude: radiusExclude, animationsOff: GameMode.active || Config.get("appearance.reduceMotion", false) === true, fpsLayer: GameHud.cfg.enabled && GameHud.cfg.layerMode === "all" }))
    property string writtenInput: ""
    property string writtenLayout: ""
    onInputTextChanged: writeLater.restart()
    onLayoutTextChanged: writeLater.restart()
    Timer {
        id: writeLater
        interval: 400
        onTriggered: {
            if (root.layoutText !== root.writtenLayout && root.layoutText !== layoutFile.text()) layoutFile.setText(root.layoutText);
            root.writtenLayout = root.layoutText;
            if (N.inputDue(root.touched, root.writtenInput, root.inputText, inputFile.text())) inputFile.setText(root.inputText);
            if (root.touched || root.writtenInput !== "") root.writtenInput = root.inputText;
        }
    }
    FileView { id: inputFile; path: root.dir + "/sell-input.kdl"; blockLoading: true; printErrors: false; atomicWrites: true }
    FileView { id: layoutFile; path: root.dir + "/sell-layout.kdl"; blockLoading: true; printErrors: false; atomicWrites: true }
    FileView { id: bindsFile; path: root.dir + "/sell-binds.kdl"; blockLoading: true; printErrors: false }

    Process {
        id: incCheck
        command: [Quickshell.shellDir + "/scripts/niri-cat.sh", "--sell", root.dir]
        stdout: StdioCollector {
            onStreamFinished: {
                const m = {};
                const have = text.trim().split("\n");
                for (const f of root.files) m[f] = have.indexOf(f) >= 0;
                root.included = m;
            }
        }
    }
    Component.onCompleted: { checkIncludes(); writeLater.restart(); bindsTidy.running = true; }
    Process { id: bindsTidy; command: [Quickshell.shellDir + "/scripts/niri-binds-write.sh", root.dir, "--tidy"] }

    property string sellKdl: ""
    property string userKdl: ""
    readonly property var shellBinds: sellKdl ? Binds.shellBinds(sellKdl, userKdl, Kdl.parse, { missing: missingCmds, keys: Config.get("shortcuts.keys", ({})) }) : ({ text: "", applied: [], skipped: [], disabled: [] })
    readonly property string shellBindsKey: JSON.stringify(shellBinds)
    property var missingCmds: []
    readonly property var userCmds: userKdl ? Binds.commandsOf(userKdl, Kdl.parse) : []
    onUserCmdsChanged: cmdCheck.check()
    Process {
        id: cmdCheck
        function check(): void { if (root.userCmds.length && !running) { asked = root.userCmds; command = Proc.haveArgv(asked); running = true; } }
        property var asked: []
        stdout: StdioCollector { onStreamFinished: { const have = Proc.present(text); root.missingCmds = cmdCheck.asked.filter(c => !have[c]); } }
    }
    Connections { target: ShellState; function onSettingsOpenChanged() { if (ShellState.settingsOpen) cmdCheck.check(); } }
    property string writtenBinds: ""
    function writeBinds(): void {
        if (sellKdl && userBindsProc.done && shellBinds.text === bindsFile.text()) { writtenBinds = shellBinds.text; return; }
        if (sellKdl && userBindsProc.done && shellBinds.text !== writtenBinds && !bindsWriter.running) {
            writtenBinds = shellBinds.text;
            bindsWriter.running = true;
        }
    }
    onShellBindsKeyChanged: writeBinds()
    FileView {
        path: Quickshell.shellDir + "/niri/sell.kdl"
        watchChanges: true
        onFileChanged: reload()
        onLoaded: root.sellKdl = text()
    }
    Process {
        id: bindsWriter
        command: [Quickshell.shellDir + "/scripts/niri-binds-write.sh", root.dir]
        stdinEnabled: true
        onStarted: { write(root.writtenBinds); stdinEnabled = false; }
        onExited: code => { stdinEnabled = true; if (code !== 0) root.writtenBinds = ""; else root.writeBinds(); }
        stderr: StdioCollector { onStreamFinished: if (text.trim()) console.warn("[sell]", text.trim()) }
    }
    Process {
        id: userBindsProc
        property bool done: false
        command: [Quickshell.shellDir + "/scripts/niri-cat.sh", root.dir]
        stdout: StdioCollector { onStreamFinished: { userBindsProc.done = true; root.userKdl = text; } }
    }
}
