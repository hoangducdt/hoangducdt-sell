pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/ssh.js" as Ssh
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var hosts: []
    property var keys: []
    property bool loaded: false
    property real readAt: 0

    function ensure(): void {
        if (lister.running || (loaded && Date.now() - readAt < 60000)) return;
        lister.running = true;
    }
    function connect(h: var): void {
        const a = Ssh.sshArgv(h);
        if (a) Quickshell.execDetached(L.terminalArgv(Config.terminal(), a));
    }

    Process {
        id: lister
        command: Proc.run(["sh", "-c", Ssh.LIST_SH])
        stdout: StdioCollector {
            onStreamFinished: {
                const r = Ssh.parse(text);
                root.hosts = r.hosts;
                root.keys = r.keys;
                root.loaded = true;
                root.readAt = Date.now();
            }
        }
    }
}
