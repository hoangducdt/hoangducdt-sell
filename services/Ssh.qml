pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/ssh.js" as Ssh
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

// 6.104: SSH for the launcher's "/ssh" (lib/ssh.js): hosts from ~/.ssh/config (+ Include) and
// known_hosts, opened in the terminal; public keys to copy. Read when the mode opens, again at most
// every minute; nothing in the background.
Singleton {
    id: root

    property var hosts: []               // [{ name, host, user, port, from }]
    property var keys: []                // [{ file, name, type, comment, line }]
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
