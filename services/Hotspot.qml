pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/hotspot.js" as H
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property string ifname: H.wifiDev(Network.devices)
    readonly property bool available: ifname !== ""
    readonly property bool active: H.isActive(Network.devices)
    readonly property bool busy: run.running || edit.running
    property string error: ""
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
    function load(): void {
        if (!secrets.running) secrets.running = true;
        if (active && ifname && !counter.running) { counter.command = Proc.run(H.stationsArgv(ifname)); counter.running = true; }
    }
    function forget(): void {
        ssid = "";
        password = "";
        clients = 0;
    }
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
        stderr: StdioCollector { id: editErr }
        onExited: code => {
            edit.input = "";
            edit.stdinEnabled = true;
            if (code !== 0) { root.error = editErr.text.trim().split("\n").pop() || "nmcli: " + code; return; }
            root.load();
            if (root.active) root.exec(H.startArgv(root.ifname, root.ssid));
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
