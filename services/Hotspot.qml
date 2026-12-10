pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/hotspot.js" as H
import "../lib/proc.js" as Proc

// Wi-Fi hotspot (NetworkManager AP profile "sell-hotspot", sharing the other connection). State
// comes from Network (its `nmcli monitor`); nothing runs here until the tile or page is used. The
// password is never put in argv, a log or config: see lib/hotspot.js.
Singleton {
    id: root

    readonly property string ifname: H.wifiDev(Network.devices)
    readonly property bool available: ifname !== ""
    readonly property bool active: H.isActive(Network.devices)
    readonly property bool busy: run.running || edit.running
    property string error: ""
    // shown on the hotspot page only (read when it opens, cleared when it closes)
    property string ssid: ""
    property string password: ""
    property int clients: 0

    function toggle(): void {
        if (busy) return;
        if (active) exec(H.stopArgv());
        else if (available) exec(H.startArgv(ifname, ""));
    }
    function exec(argv: var): void {
        if (!argv) return;
        error = "";
        run.command = argv;
        run.running = true;
    }
    // the page: read SSID + password (and the client count while it is up)
    function load(): void {
        if (!secrets.running) secrets.running = true;
        if (active && ifname && !counter.running) { counter.command = Proc.run(H.stationsArgv(ifname)); counter.running = true; }
    }
    function forget(): void {
        ssid = "";
        password = "";
        clients = 0;
    }
    // save a new SSID / password (empty password = keep it); applied at once if the hotspot is up
    function save(newSsid: string, newPassword: string): bool {
        const input = H.editInput(newSsid, newPassword);
        if (input === null || busy) return false;
        error = "";
        edit.input = input;
        edit.running = true;
        return true;
    }

    Process {
        id: run
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            if (code !== 0) root.error = runErr.text.trim().split("\n").pop().replace(/^Error:\s*/, "") || "nmcli: " + code;
            Network.refresh();
            if (code === 0 && root.ssid !== "") root.load();
        }
    }
    Process {
        id: edit
        property string input: ""
        command: H.editArgv()
        stdinEnabled: true
        onStarted: { write(input); input = ""; stdinEnabled = false; }
        // (stdout echoes the commands, password included: it is not collected)
        stderr: StdioCollector { id: editErr }
        onExited: code => {
            edit.input = "";
            edit.stdinEnabled = true;
            if (code !== 0) { root.error = editErr.text.trim().split("\n").pop() || "nmcli: " + code; return; }
            root.load();
            if (root.active) root.exec(H.startArgv(root.ifname, root.ssid));   // re-activate with the new settings
        }
    }
    Process {
        id: secrets
        command: Proc.run(H.secretsArgv())
        stdout: StdioCollector {
            onStreamFinished: { const s = H.parseSecrets(text); root.ssid = s.ssid; root.password = s.password; }
        }
    }
    Process {
        id: counter
        stdout: StdioCollector { onStreamFinished: root.clients = H.stations(text) }
    }
}
