pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/vpnextra.js" as V
import "../lib/proc.js" as Proc

// 6.27.1: per VPN profile extras (Settings → Network → VPN, the tune button of a profile):
//  · DNS servers of its own — kept in the NetworkManager profile (nmcli modify by uuid through
//    Network's VPN queue; NetworkManager's polkit rules decide, the shell runs nothing as root);
//  · a system proxy (GNOME proxy settings, per user) set while that profile is up and put back to the
//    mode it had before when it goes down. What the shell applied lives in the state file, so a restart
//    (or a crash) while a VPN was up still puts the old mode back.
Singleton {
    id: root

    readonly property var proxies: Config.get("network.vpnProxy", ({}))
    readonly property string want: {
        const p = V.proxyFor(Network.vpns, root.proxies);
        return V.parseProxy(p) ? p : "";
    }
    property bool loaded: false
    property string applied: ""        // the proxy the shell set ("" = none)
    property string prevMode: "none"   // the mode before it
    property string error: ""
    property var dnsOf: ({})           // uuid → "1.1.1.1, …" as NetworkManager has it
    property var queue: []

    onWantChanged: sync()
    onLoadedChanged: sync()

    function setProxy(uuid: string, text: string): bool {
        const p = V.parseProxy(text);
        if (p === null) return false;
        const m = Object.assign({}, root.proxies);
        if (p) m[uuid] = String(text).trim(); else delete m[uuid];
        Config.set("network.vpnProxy", m);
        return true;
    }
    function setDns(uuid: string, text: string, active: bool): bool {
        const argv = V.dnsArgv(uuid, V.parseDns(text));
        if (!argv) return false;
        const d = Object.assign({}, root.dnsOf); d[uuid] = text.trim(); root.dnsOf = d;
        // NetworkManager takes a changed profile at its next start: an active one is brought up again
        Network.vpnRunAll(active ? [argv, ["nmcli", "-w", "30", "connection", "up", "uuid", uuid]] : [argv]);
        return true;
    }
    function loadDns(uuid: string): void {
        const argv = V.dnsShowArgv(uuid);
        if (!argv || dnsProc.running) return;
        dnsProc.uuid = uuid;
        dnsProc.command = Proc.run(argv);
        dnsProc.running = true;
    }

    function sync(): void {
        if (!root.loaded || root.want === root.applied || runner.running || getter.running) return;
        root.error = "";
        if (root.want && !root.applied) { getter.running = true; return; }   // remember the mode first
        root.apply();
    }
    function apply(): void {
        const target = root.want;
        root.queue = target ? V.proxyOnArgvs(V.parseProxy(target)) : [V.proxyOffArgv(root.prevMode)];
        root.applied = target;
        stateView.setText(JSON.stringify({ applied: root.applied, prev: root.prevMode }) + "\n");
        root.next();
    }
    function next(): void {
        if (!root.queue.length) { root.sync(); return; }
        runner.command = Proc.run(root.queue[0]);
        root.queue = root.queue.slice(1);
        runner.running = true;
    }

    FileView {
        id: stateView
        path: Paths.stateDir + "/vpn-proxy.json"
        printErrors: false
        onLoaded: {
            try {
                const s = JSON.parse(text());
                root.applied = typeof s.applied === "string" ? s.applied : "";
                root.prevMode = V.MODES.indexOf(s.prev) >= 0 ? s.prev : "none";
            } catch (e) {}
            root.loaded = true;
        }
        onLoadFailed: root.loaded = true
    }
    Process {
        id: getter
        command: Proc.run(["gsettings", "get", "org.gnome.system.proxy", "mode"])
        stdout: StdioCollector { id: getOut }
        onExited: code => {
            if (code !== 0) { root.error = "gsettings: " + code; return; }   // (no gsettings: nothing to set)
            const m = getOut.text.trim().replace(/^'|'$/g, "");
            root.prevMode = V.MODES.indexOf(m) >= 0 ? m : "none";
            root.apply();
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            if (code !== 0) { root.error = runErr.text.trim().split("\n").pop() || "gsettings: " + code; root.queue = []; return; }
            root.next();
        }
    }
    Process {
        id: dnsProc
        property string uuid: ""
        stdout: StdioCollector {
            onStreamFinished: { const d = Object.assign({}, root.dnsOf); d[dnsProc.uuid] = V.dnsText(text); root.dnsOf = d; }
        }
    }
}
