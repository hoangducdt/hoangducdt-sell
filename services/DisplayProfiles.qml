pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.components
import "../lib/dispprofiles.js" as DP
import "../lib/outputs.js" as Out
import "../lib/proc.js" as Proc

// Display profiles (5.50, lib/dispprofiles.js): Settings → Màn hình saves the current layout under the
// set of connected monitors (display.profiles); when the set changes (a dock plugged / pulled) and a
// profile matches, it is applied live through niri IPC, one command after another (monitors turned on
// before others go off). Only a change of the set applies — a monitor turned off by hand stays off —
// except that a set with every monitor off always gets them back on.
Singleton {
    id: root
    property var outs: []
    // the last answer of `niri msg --json outputs` as it came (port → output): Settings → Màn hình reads
    // it too — one lister for both (audit 5 R1#15)
    property var raw: ({})
    readonly property string key: DP.profileKey(outs, Out.outputId)
    readonly property var profiles: Config.get("display.profiles", {})
    readonly property bool saved: key !== "" && profiles[key] !== undefined
    readonly property bool auto: Config.get("display.autoProfiles", true)
    property string appliedKey: ""
    property var queue: []

    // (captured from a fresh answer of niri: `outs` is only re-read when the set changes, and a scale or
    // position just applied sends no screensChanged — audit 5 R3#1)
    property bool _saveNext: false
    function save(): void { _saveNext = true; lister.rerun(); }
    function _capture(): void {
        if (!key) return;
        const p = Object.assign({}, profiles);
        p[key] = DP.capture(outs, Out.outputId);
        Config.set("display.profiles", p);
        appliedKey = key;
    }
    function forget(k: string): void {
        const p = Object.assign({}, profiles);
        delete p[k];
        Config.set("display.profiles", p);
    }
    function refresh(): void { lister.rerun(); }

    // (not before the config is read — the profiles would look empty, and the set counted as applied:
    // audit 5 R3#16; not while commands are still running — `outs` would be the state before them, and
    // the same commands queued twice: checked again once the queue is done — audit 5 R1#10)
    property bool _recheck: false
    function _check(): void {
        if (!outs.length || !Config.loadedOk) return;
        if (runner.running || queue.length) { _recheck = true; return; }
        const changed = key !== appliedKey;
        appliedKey = key;
        const cmds = DP.plan(changed && auto ? (profiles[key] ?? null) : null, outs, Out.outputId);
        if (!cmds.length) return;
        console.info("[sell] display profile:", key, JSON.stringify(cmds));
        queue = queue.concat(cmds);
        if (!runner.running) _next();
    }
    function _next(): void {
        if (!queue.length) {
            if (_recheck) { _recheck = false; lister.rerun(); }
            return;
        }
        runner.command = Proc.run(queue[0]);
        queue = queue.slice(1);
        runner.running = true;
    }

    RerunProcess {
        id: lister
        running: true
        command: Proc.run(["niri", "msg", "--json", "outputs"])
        stdout: StdioCollector {
            onStreamFinished: {
                try { const j = JSON.parse(text); root.outs = DP.list(j); root.raw = j; } catch (e) { root._saveNext = false; return; }
                root._check();
                if (root._saveNext) { root._saveNext = false; root._capture(); }
            }
        }
    }
    // (niri answers a refused output command with an error on stderr / a non-zero exit: logged — audit 5 R1#10)
    Process {
        id: runner
        stderr: StdioCollector { onStreamFinished: if (text.trim()) console.warn("[sell] display profile:", JSON.stringify(runner.command), text.trim()) }
        onExited: (code, status) => { if (code !== 0) console.warn("[sell] display profile: exit", code, JSON.stringify(runner.command)); }
        // (the next command a turn later: the exit / stderr above still see this one)
        onRunningChanged: if (!running) Qt.callLater(root._next)
    }
    // a dock brings its monitors one after another: wait for the set to settle
    Timer { id: settle; interval: 1500; onTriggered: lister.rerun() }
    Connections {
        target: Quickshell
        function onScreensChanged() { settle.restart(); }
    }
    Connections {
        target: Config
        function onLoadedOkChanged() { if (Config.loadedOk) root._check(); }
    }
}
