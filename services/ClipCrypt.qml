pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/clipcrypt.js" as CC

// 6.133.2: clipboard history encrypted on disk (clipboard.encrypt, lib/clipcrypt.js). On: the cliphist
// database on tmpfs, loaded from the gpg file at start before the clipboard watchers run (Clipboard.qml
// waits for `ready`), saved every 10 minutes when it changed, on lock and before sleep. Off: nothing runs.
Singleton {
    id: root

    readonly property bool on: Config.get("clipboard.encrypt", false) === true
    property bool ready: false            // the watchers may store (off, or the history loaded)
    property string error: ""
    property int errorCode: 0
    property real savedAt: 0
    readonly property string cacheDir: Paths.cacheHome + "/cliphist"
    readonly property string runDir: Paths.runtimeDir + "/" + Paths.appName + "-cliphist"
    readonly property string file: Paths.stateDir + "/clipboard.gpg"

    property bool started: false
    Component.onCompleted: { started = true; apply(true); }
    onOnChanged: if (started) apply(false)
    function apply(boot: bool): void {
        retry.stop();
        if (on) { ready = false; run(boot ? "load" : "enable"); }
        else { if (!boot) run("disable"); else ready = true; }
    }
    function save(): void { if (on && ready) run("save"); }
    function discard(): void { if (on) run("discard"); }

    // one script at a time; the last asked waits
    property string pending: ""
    function run(kind: string): void {
        if (job.running) { pending = kind; return; }
        const sh = { enable: CC.ENABLE_SH, load: CC.LOAD_SH, save: CC.SAVE_SH, disable: CC.DISABLE_SH, discard: CC.DISCARD_SH }[kind];
        job.kind = kind;
        job.command = CC.argv(sh, root.cacheDir, root.runDir, root.file);
        job.running = true;
    }
    Process {
        id: job
        property string kind: ""
        onExited: code => {
            const k = kind;
            root.errorCode = code;
            root.error = CC.errorOf(code);
            if (k === "enable" || k === "load") {
                root.ready = code === 0;
                if (code === 0) root.savedAt = Date.now();
                else if (code === 2) retry.restart();   // the keyring opens a little after login
            } else if (k === "disable") root.ready = code === 0 || !root.on;
            else if (k === "save" && code === 0) root.savedAt = Date.now();
            else if (k === "discard") Qt.callLater(() => root.run("load"));
            if (root.pending !== "") { const p = root.pending; root.pending = ""; root.run(p); }
        }
    }
    Timer { id: retry; interval: 30000; onTriggered: if (root.on && !root.ready) root.run("load") }
    Timer { interval: 600000; repeat: true; running: root.on && root.ready; onTriggered: root.save() }
    Connections {
        target: ShellState
        function onLockedChanged(): void { if (ShellState.locked) root.save(); }
    }
}
