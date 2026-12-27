pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/proc.js" as Proc
import "../lib/clipcrypt.js" as CC
import "../lib/clipstore.js" as CS

Singleton {
    id: root

    readonly property bool on: Config.get("clipboard.encrypt", false) === true
    property bool ready: false
    property string error: ""
    property int errorCode: 0
    property real savedAt: 0
    readonly property string cacheDir: Paths.cacheHome + "/cliphist"
    readonly property string runDir: Paths.runtimeDir + "/" + Paths.appName + "-cliphist"
    readonly property string file: Paths.stateDir + "/clipboard.gpg"

    readonly property string bin: CS.binary(Paths.home, Quickshell.env("SELL_CLIP_BINDIR"))
    property bool built: false
    readonly property bool sell: built && Config.get("clipboard.sellStore", false) === true
    readonly property string plainPictures: Paths.cacheDir + "/clip"
    readonly property string pictures: sell && on ? Paths.runtimeDir + "/" + Paths.appName + "-clip-pictures" : plainPictures
    onSellChanged: if (started) apply(true)
    function look(): void { if (!finder.running) finder.running = true; }
    Process {
        id: finder
        running: true
        command: ["test", "-x", root.bin]
        onExited: code => {
            root.built = code === 0;
            if (!root.started) { root.started = true; root.apply(true); }
        }
    }

    property bool started: false
    onOnChanged: if (started) apply(false)
    function apply(boot: bool): void {
        retry.stop();
        if (sell) { ready = false; run(on ? "load" : "disable"); }
        else if (on) { ready = false; run(boot ? "load" : "enable"); }
        else { if (!boot) run("disable"); else ready = true; }
    }
    readonly property bool locked: on && !ready && error !== ""
    function unlock(): void { if (locked) run("load"); }
    function failed(code: int): void {
        if (!sell || !on || !ready) return;
        ready = false;
        errorCode = code;
        error = CS.errorOf(code);
        if (code === 2) retry.restart();
    }
    function save(): void { if (!sell && on && ready && pending === "") run("save"); }
    function discard(): void { if (on) run("discard"); }

    property string pending: ""
    function run(kind: string): void {
        if (job.running) { pending = kind; return; }
        const sh = { enable: CC.ENABLE_SH, load: CC.LOAD_SH, save: CC.SAVE_SH, disable: CC.DISABLE_SH, discard: CC.DISCARD_SH }[kind];
        job.kind = kind;
        job.store = root.sell;
        job.command = root.sell ? Proc.run(CS.cryptCmd(root.bin, kind, root.plainPictures)) : CC.argv(sh, root.cacheDir, root.runDir, root.file);
        job.running = true;
    }
    Process {
        id: job
        property string kind: ""
        property bool store: false
        onExited: code => {
            const k = kind;
            root.errorCode = code;
            root.error = store ? CS.errorOf(code) : CC.errorOf(code);
            if (k === "enable" || k === "load" || k === "retry") {
                root.ready = code === 0;
                if (code === 0) root.savedAt = Date.now();
                else if (code === 2) retry.restart();
            } else if (k === "disable") root.ready = code === 0 || !root.on;
            else if (k === "save" && code === 0) root.savedAt = Date.now();
            else if (k === "discard") Qt.callLater(() => root.run("load"));
            if (root.pending !== "") { const p = root.pending; root.pending = ""; root.run(p); }
        }
    }
    Timer { id: retry; interval: 30000; onTriggered: if (root.on && !root.ready) root.run(root.sell ? "retry" : "load") }
    Timer { interval: 600000; repeat: true; running: root.on && root.ready; onTriggered: root.save() }
    Connections {
        target: ShellState
        function onLockedChanged(): void { if (ShellState.locked) root.save(); }
    }
}
