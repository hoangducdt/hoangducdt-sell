pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.components
import "../lib/dispprofiles.js" as DP
import "../lib/outputs.js" as Out
import "../lib/kdl.js" as Kdl
import "../lib/autorotate.js" as Ar
import "../lib/proc.js" as Proc

Singleton {
    id: root
    property var outs: []
    property var raw: ({})
    readonly property string key: DP.profileKey(outs, Out.outputId)
    readonly property var profiles: Config.get("display.profiles", {})
    readonly property bool saved: key !== "" && profiles[key] !== undefined
    readonly property bool auto: Config.get("display.autoProfiles", true)
    property string appliedKey: ""
    property var queue: []

    property bool _saveNext: false
    function save(): void { _saveNext = true; lister.rerun(); }
    function _capture(): void {
        if (!key) return;
        const p = Object.assign({}, profiles);
        p[key] = DP.capture(outs, Out.outputId, extraOf);
        Config.set("display.profiles", p);
        appliedKey = key;
    }
    function extraOf(o: var): var {
        const turning = AutoRotate.available && !AutoRotate.locked && Ar.builtin([o.name]) === o.name;
        return { transform: turning ? undefined : Out.transformName(o.logical?.transform),
                 vrr: o.vrr_supported ? Out.vrrMode({ name: Out.outputId(o, outs), port: o.name }, DisplayApply.text, Kdl.parse, o.vrr_enabled ?? false) : undefined };
    }
    function forget(k: string): void {
        const p = Object.assign({}, profiles);
        delete p[k];
        Config.set("display.profiles", p);
    }
    function refresh(): void { lister.rerun(); }

    property bool _recheck: false
    function _check(): void {
        if (!outs.length || !Config.loadedOk) return;
        if (runner.running || queue.length) { _recheck = true; return; }
        const changed = key !== appliedKey;
        appliedKey = key;
        const cmds = DP.plan(changed && auto ? (profiles[key] ?? null) : null, outs, Out.outputId, extraOf);
        if (!cmds.length) return;
        console.info("[sell] display profile:", key, JSON.stringify(cmds));
        run(cmds);
    }
    function run(cmds: var): void {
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
    Process {
        id: runner
        stderr: StdioCollector { onStreamFinished: if (text.trim()) console.warn("[sell] display profile:", JSON.stringify(runner.command), text.trim()) }
        onExited: (code, status) => { if (code !== 0) console.warn("[sell] display profile: exit", code, JSON.stringify(runner.command)); }
        onRunningChanged: if (!running) Qt.callLater(root._next)
    }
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
