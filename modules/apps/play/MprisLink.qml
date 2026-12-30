import QtQuick
import Quickshell
import Quickshell.Io
import qs.services
import "../../../lib/player.js" as P
import "../../../lib/filebrowser.js" as FB

Item {
    id: root

    property var info: ({})
    property var position: () => 0
    property bool wanted: false
    property bool jumped: false
    signal asked(var m)

    function send(): void {
        if (!proc.ready) return;
        proc.write(JSON.stringify(Object.assign({}, info, { position: Math.round(position()), seeked: jumped })) + "\n");
        jumped = false;
    }
    function moved(): void { jumped = true; Qt.callLater(send); }
    onInfoChanged: Qt.callLater(send)

    Process {
        id: proc
        property bool ready: false
        running: root.wanted
        stdinEnabled: true
        command: P.busArgv(Quickshell.shellDir, FB.binDir(Quickshell.env("SELL_FILES_BINDIR"), Paths.home), "hoangducdt_sell.instance" + Quickshell.processId)
        stdout: SplitParser { onRead: line => { const m = P.busCommand(line); if (m) root.asked(m); } }
        stderr: StdioCollector { id: err }
        onStarted: { ready = true; root.send(); }
        onExited: code => { ready = false; if (code !== 0) console.warn("mpris:", err.text.trim().split("\n").pop()); }
    }
}
