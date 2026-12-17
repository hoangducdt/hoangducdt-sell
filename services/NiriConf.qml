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

// Writes Settings' niri fragments (sell-input.kdl, sell-layout.kdl) whenever the related config
// changes. niri reloads included files automatically. Also reports whether the user's
// config.kdl includes them; adding the includes (button / install) goes through
// scripts/niri-include.sh → niri-cfg-write.sh (validated on a copy, backed up).
Singleton {
    id: root

    readonly property string dir: Paths.configHome + "/niri"
    readonly property var inputCfg: Config.get("niri.input", ({}))
    readonly property var layoutCfg: Config.get("niri.layout", ({}))
    property var included: ({})        // file → bool
    readonly property var files: ["sell-input.kdl", "sell-layout.kdl", "sell-colors.kdl", "sell-outputs.kdl", "sell-binds.kdl"]

    function set(path: string, value: var): void { Config.set("niri." + path, value); }

    // ── Flags (tap, focus-follows-mouse, prefer-no-csd…): the real state, the user's files included ──
    // (userKdl: their config as niri reads it, sell-* left out; re-read by checkIncludes())
    readonly property var userFlags: N.userFlags(userKdl, Kdl.parse)
    function flag(key: string): var { return N.flagState(key, Config.get("niri." + key, undefined), root.userFlags[key]); }
    // the user's files (NiriCfg's, editable from Settings) that turn the flag on
    function flagFiles(key: string): var {
        return Object.keys(NiriCfg.files).filter(k => N.userFlags(NiriCfg.text(k), Kdl.parse)[key] === true).map(k => NiriCfg.files[k]);
    }
    // Remove the flag's lines from those files (niri-cfg-write.sh: validated on a copy, backed up).
    function stripUserFlag(key: string): void {
        Config.set("niri." + key, false);
        for (const k of Object.keys(NiriCfg.files))
            if (N.userFlags(NiriCfg.text(k), Kdl.parse)[key] === true) NiriCfg.edit(k, t => N.stripFlag(t, key, Kdl));
    }
    Connections { target: NiriCfg; function onJobDone(key: string): void { userBindsProc.running = true; } }
    Connections { target: NiriBinds; function onJobDone(key: string): void { userBindsProc.running = true; } }
    function includeLines(): string { return files.map(f => 'include "' + f + '"').join("\n"); }
    // Copy the include lines — after making sure every referenced fragment exists (a missing
    // included file makes niri reject the whole config).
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

    // Write only when the generated text really changes (Config re-merges fresh objects on
    // every set) and only once the user has niri settings at all — so niri isn't reloaded for
    // unrelated settings and no files appear for people who never touched these pages.
    readonly property bool touched: Config.get("niri", null) !== null
    readonly property string inputText: N.inputKdl(inputCfg) || "// sell: no input overrides\n"
    // apps with their own corner radius / clip rule in the user's rules file keep it: the shell's
    // every-window radius rule (written after it) excludes them
    property var radiusExclude: []
    FileView {
        path: root.dir + "/cfg/rules.kdl"
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: { try { root.radiusExclude = R.shapeExcludes(R.parse(text(), Kdl.parse)); } catch (e) { root.radiusExclude = []; } }
    }
    readonly property string layoutText: N.layoutKdl(Object.assign({ hotCornersOff: true }, layoutCfg, { radiusExclude: radiusExclude, animationsOff: GameMode.active || Config.get("appearance.reduceMotion", false) === true, fpsLayer: GameHud.cfg.enabled && GameHud.cfg.layerMode === "all" }))   // (last: never taken from config/presets) || "// sell: no layout overrides\n"
    property string writtenInput: ""
    property string writtenLayout: ""
    onInputTextChanged: writeLater.restart()
    onLayoutTextChanged: writeLater.restart()
    Timer {
        id: writeLater
        interval: 400
        onTriggered: {
            // the layout fragment always: it turns niri's own hot corner off (the shell runs them)
            // (compared with the file on disk too: a restart with nothing changed writes nothing — niri
            // re-reads its whole config on every write)
            if (root.layoutText !== root.writtenLayout && root.layoutText !== layoutFile.text()) layoutFile.setText(root.layoutText);
            root.writtenLayout = root.layoutText;
            if (!root.touched) return;
            if (root.inputText !== root.writtenInput && root.inputText !== inputFile.text()) inputFile.setText(root.inputText);
            root.writtenInput = root.inputText;
        }
    }
    FileView { id: inputFile; path: root.dir + "/sell-input.kdl"; blockLoading: true; printErrors: false; atomicWrites: true }
    FileView { id: layoutFile; path: root.dir + "/sell-layout.kdl"; blockLoading: true; printErrors: false; atomicWrites: true }
    FileView { id: bindsFile; path: root.dir + "/sell-binds.kdl"; blockLoading: true; printErrors: false }

    Process {
        id: incCheck
        // Commented-out includes (// include …) don't count.
        command: ["sh", "-c", 'cat "$1"/config.kdl "$1"/cfg/*.kdl 2>/dev/null | grep -v "^[[:space:]]*//" | grep -o "include \\"[^\\"]*sell-[a-z]*\\.kdl\\"" ', "sh", root.dir]
        stdout: StdioCollector {
            onStreamFinished: {
                const m = {};
                for (const f of root.files) m[f] = text.indexOf(f) >= 0;
                root.included = m;
            }
        }
    }
    Component.onCompleted: { checkIncludes(); writeLater.restart(); bindsTidy.running = true; }
    Process { id: bindsTidy; command: [Quickshell.shellDir + "/scripts/niri-binds-write.sh", root.dir, "--tidy"] }

    // ── The shell's shortcuts (niri/sell.kdl) → sell-binds.kdl ──
    // Keys the user bound themselves stay theirs (only free keys and binds whose program is gone
    // are taken); the result lists both so Settings can show them.
    property string sellKdl: ""
    property string userKdl: ""
    readonly property var shellBinds: sellKdl ? Binds.shellBinds(sellKdl, userKdl, Kdl.parse, { missing: missingCmds, keys: Config.get("shortcuts.keys", ({})) }) : ({ text: "", applied: [], skipped: [], disabled: [] })
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string shellBindsKey: JSON.stringify(shellBinds)
    // programs the user's binds start that aren't installed: those keys are free for the shell
    property var missingCmds: []
    readonly property var userCmds: userKdl ? Binds.commandsOf(userKdl, Kdl.parse) : []
    onUserCmdsChanged: cmdCheck.check()
    Process {
        id: cmdCheck
        function check(): void { if (root.userCmds.length && !running) { asked = root.userCmds; command = Proc.haveArgv(asked); running = true; } }
        property var asked: []
        stdout: StdioCollector { onStreamFinished: { const have = Proc.present(text); root.missingCmds = cmdCheck.asked.filter(c => !have[c]); } }
    }
    // (no timer: checked when the user's binds change and when Settings opens)
    Connections { target: ShellState; function onSettingsOpenChanged() { if (ShellState.settingsOpen) cmdCheck.check(); } }
    property string writtenBinds: ""
    function writeBinds(): void {
        if (sellKdl && userBindsProc.done && shellBinds.text === bindsFile.text()) { writtenBinds = shellBinds.text; return; }   // already on disk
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
    // checked alone by `niri validate`, then through the config writer (lock, backup); an invalid
    // one keeps the previous file (scripts/niri-binds-write.sh)
    Process {
        id: bindsWriter
        command: [Quickshell.shellDir + "/scripts/niri-binds-write.sh", root.dir]
        stdinEnabled: true
        onStarted: { write(root.writtenBinds); stdinEnabled = false; }
        // a change that came during the write is written now (no retry after a failure: no loop)
        onExited: code => { stdinEnabled = true; if (code !== 0) root.writtenBinds = ""; else root.writeBinds(); }
        stderr: StdioCollector { onStreamFinished: if (text.trim()) console.warn("[sell]", text.trim()) }
    }
    Process {
        id: userBindsProc
        property bool done: false
        // the user's config as niri reads it (includes expanded in order; sell-* left out)
        command: [Quickshell.shellDir + "/scripts/niri-cat.sh", root.dir]
        stdout: StdioCollector { onStreamFinished: { userBindsProc.done = true; root.userKdl = text; } }
    }
}
