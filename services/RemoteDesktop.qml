pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/remotedesk.js" as Rd
import "../lib/proc.js" as Proc

// 6.52.1: the remote desktop tile — wayvnc, started and stopped from the system panel (lib/remotedesk.js).
// It dies with the shell (pdeathsig). available: wayvnc is installed.
Singleton {
    id: root

    property bool available: false
    readonly property bool running: server.running
    property string where: ""
    property string error: ""          // "" | "noauth" | "exit"

    // wayvnc's config is read at each start (it may have been written since): enable_auth decides the network
    function toggle(): void {
        if (server.running) { server.stopping = true; server.running = false; return; }
        if (!cfgRead.running) cfgRead.running = true;
    }
    function start(cfgText: string): void {
        const p = Rd.plan(Config.get("remoteDesktop", ({ lan: false, port: 5900 })), Rd.parseCfg(cfgText));
        if (p.error) { root.error = p.error; return; }
        root.error = "";
        root.where = p.where;
        server.command = Proc.guarded(p.argv);
        server.running = true;
    }

    Process {
        id: cfgRead
        command: ["sh", "-c", 'cat -- "$1" 2>/dev/null; :', "sh", Paths.configHome + "/wayvnc/config"]
        stdout: StdioCollector { onStreamFinished: root.start(text) }
    }
    Process {
        running: true
        command: Proc.haveArgv(["wayvnc"])
        stdout: StdioCollector { onStreamFinished: root.available = !!Proc.present(text).wayvnc }
    }
    Process {
        id: server
        property double startedAt: 0
        property bool stopping: false
        onStarted: { startedAt = Date.now(); stopping = false; }
        // wayvnc gone by itself within 3 s of starting: it could not start (port in use, protocols missing)
        onExited: (code) => { if (!stopping && code !== 0 && Date.now() - startedAt < 3000) root.error = "exit"; stopping = false; }
    }
}
