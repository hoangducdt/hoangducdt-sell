pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/mirror.js" as M
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property bool available: false
    readonly property string targetPort: Config.portOf(Config.get("mirror.target", ""))
    readonly property var screens: Quickshell.screens.map(s => s.name)
    readonly property bool possible: available && screens.length > 1
    readonly property bool running: proc.running
    property string from: ""
    property string to: ""
    property var before: null
    property bool stopping: false

    function check(): void { probe.running = true; }
    function toggle(): void { running ? stop() : start("", ""); }
    function start(source: string, target: string): string {
        if (running) return "running";
        if (!available) return "missing";
        const p = source && target ? { from: source, to: target } : M.pick(screens, Niri.focusedOutput ?? "", targetPort);
        const cmd = p ? M.argv(screens, p.from, p.to, { scaling: Config.get("mirror.scaling", "fit"), cursor: Config.get("mirror.cursor", true) },
                               I18n.tr("Trình chiếu %1").arg(p.from)) : null;
        if (!cmd) return "screens";
        from = p.from; to = p.to;
        before = Niri.focusedWindow?.id ?? null;
        stopping = false;
        proc.command = Proc.guarded(cmd);
        proc.running = true;
        return "ok";
    }
    function stop(): void { stopping = true; proc.running = false; }
    onScreensChanged: if (running && !(screens.includes(from) && screens.includes(to))) stop()

    readonly property var win: running ? Niri.windows.find(w => w.pid === proc.processId) ?? null : null
    readonly property bool mapped: win !== null
    onMappedChanged: if (mapped) place.restart()
    Timer {
        id: place
        interval: 250
        onTriggered: {
            if (!root.win) return;
            if (!M.covers(root.win, Quickshell.screens.find(s => s.name === root.to))) Niri.action("fullscreen-window", "--id", root.win.id);
            Niri.action(...M.giveBack(root.before, Niri.windows, Niri.state.workspaces, root.from, root.to));
        }
    }

    Process {
        id: proc
        stderr: StdioCollector { id: err }
        onExited: code => {
            if (code === 0 || root.stopping) return;
            const line = err.text.trim().split("\n").pop();
            Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Trình chiếu đã dừng"), line, { icon: "video-display" }));
        }
    }
    Process {
        id: probe
        running: true
        command: Proc.haveArgv(["wl-mirror"])
        stdout: StdioCollector { onStreamFinished: root.available = !!Proc.present(text)["wl-mirror"] }
    }
}
