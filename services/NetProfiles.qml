pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.components
import "../lib/netprofile.js" as P
import "../lib/globaldns.js" as G
import "../lib/proc.js" as Proc

// 6.156: the IP settings of every wired profile and the Wi-Fi in use (docs/6.156-net-profiles.md;
// lib/netprofile.js) — Settings → Network → "Mạng dây và Wi-Fi đang dùng". Read on demand (the page open,
// a change applied); written through nmcli (polkit asks: the shell's own agent shows the prompt).
// 6.156.1: each network takes the shared DNS or keeps its own. NetworkManager's global DNS overrides
// every profile, so with one network keeping its own the shared DNS is written into the others instead
// ("per-profile" mode, config network.dnsOwn / network.dnsShared); none left → the global file again.
Singleton {
    id: root

    property var profiles: []          // lib/netprofile.js parse
    property string busyUuid: ""       // the profile being written ("*" the shared DNS)
    property string error: ""          // nmcli's last line when writing failed
    property string errorUuid: ""
    property var queue: []

    readonly property var own: Config.get("network.dnsOwn", [])
    readonly property bool perProfile: own.length > 0
    readonly property var shared: Config.get("network.dnsShared", null) ?? { servers: [], dot: null }
    function isOwn(uuid: string): bool { return own.indexOf(uuid) >= 0; }

    function load(): void { lister.rerun(); }
    // the edited form → true when it was valid (written or nothing to write). ownDns: the network keeps
    // its own DNS (the form's), else it takes the shared one.
    function apply(prof: var, form: var, ownDns: bool): bool {
        if (!VpnExtra.dnsSharedAvail) ownDns = true;   // (no shared DNS at all: each network its own, as before)
        if (!ownDns) { form.v4.dns = prof.v4.dns; form.v6.dns = prof.v6.dns; }   // (the shared DNS: written below)
        const argvs = P.applyArgvs(prof, form);
        if (argvs === null) return false;
        if (runner.running) return true;
        error = ""; errorUuid = "";
        busyUuid = prof.uuid;
        let steps = argvs.slice();
        if (VpnExtra.dnsSharedAvail && ownDns !== isOwn(prof.uuid)) steps = steps.concat(setOwn(prof.uuid, ownDns));
        if (!steps.length) { busyUuid = ""; return true; }
        queue = steps;
        next();
        return true;
    }
    // the steps of marking one network: leaving global mode drops the global file and writes the shared
    // DNS into the others; the last one back → the others to the network's own, the global file again
    function setOwn(uuid: string, on: bool): var {
        const list = P.ownWith(own, uuid, on), was = perProfile;
        const steps = [];
        if (!was && list.length) {
            const g = VpnExtra.dnsGlobal;
            Config.set("network.dnsShared", { servers: g.servers, dot: g.dot });
            if (g.exists && g.ours && VpnExtra.dnsHelper) steps.push(G.argv([], 0));
        }
        Config.set("network.dnsOwn", list);
        if (list.length) {
            const servers = was ? shared.servers : VpnExtra.dnsGlobal.servers;
            const dot = was ? shared.dot : VpnExtra.dnsGlobal.dot;
            if (!on) steps.push.apply(steps, P.sharedArgvs(all.find(p => p.uuid === uuid) ?? { uuid: uuid }, servers, dot) ?? []);
            else if (!was) for (const p of all) if (list.indexOf(p.uuid) < 0) steps.push.apply(steps, P.sharedArgvs(p, servers, dot) ?? []);
        } else if (was && VpnExtra.dnsHelper) {
            for (const p of all) steps.push.apply(steps, P.sharedArgvs(p, [], null) ?? []);
            if (shared.servers.length) steps.push(G.argv(shared.servers, shared.dot));
        }
        return steps;
    }
    // the DNS switch in per-profile mode (VpnExtra.switchDns): the shared servers into every network
    // that does not keep its own
    function setShared(servers: var, dot: var): string {
        if (runner.running) return I18n.tr("Đang đổi DNS…");
        Config.set("network.dnsShared", { servers: servers, dot: dot });
        const steps = [];
        for (const p of all) if (!isOwn(p.uuid)) steps.push.apply(steps, P.sharedArgvs(p, servers, dot) ?? []);
        error = ""; errorUuid = "";
        busyUuid = "*";
        queue = steps;
        next();
        return "";
    }
    // ── 6.157.1: the wired card's name (root helper lan-name; from the next start) ──
    property bool lanHelper: false
    property var link: P.parseLink("")   // { mac, name } of /etc/systemd/network/10-lan.link
    function setLanName(prof: var, name: string): string {
        if (!lanHelper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        const argvs = name === "" ? P.lanClearArgvs(prof) : P.lanNameArgvs(prof, name);
        if (!argvs) return I18n.tr("Tên card: chữ, số, _ -; tối đa 15 ký tự; không dùng tên của kernel (eth0, wlan0…)");
        if (runner.running) return I18n.tr("Đang thực hiện…");
        error = ""; errorUuid = "";
        busyUuid = prof.uuid;
        queue = argvs;
        next();
        return "";
    }
    Process {
        id: lanProbe
        running: true
        command: ["sh", "-c", '[ -x "$1" ]', "sh", P.LAN_HELPER]
        onExited: code => root.lanHelper = code === 0
    }
    FileView {
        path: P.LINK_PATH
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: root.link = P.parseLink(text())
        onLoadFailed: root.link = P.parseLink("")
    }

    function next(): void {
        if (!queue.length) { busyUuid = ""; load(); lanProbe.running = true; Network.refresh(); VpnExtra.readDevDns(); return; }
        runner.command = queue[0];
        queue = queue.slice(1);
        runner.running = true;
    }

    // every wired / Wi-Fi profile, saved ones too (the shared DNS goes into each)
    property var all: []
    RerunProcess {
        id: allLister
        command: Proc.run(P.ALL_ARGV)
        stdout: StdioCollector { onStreamFinished: root.all = P.parseAll(text) }
    }
    RerunProcess {
        id: lister
        command: Proc.run(P.LIST_ARGV)
        stdout: StdioCollector {
            onStreamFinished: {
                root.profiles = P.parse(text);
                allLister.rerun();
                // per-profile mode: a network joined since (a new Wi-Fi) takes the shared DNS
                if (!root.perProfile || runner.running) return;
                const steps = [];
                for (const p of root.profiles)
                    if (p.active && !root.isOwn(p.uuid) && P.needsShared(p, root.shared.servers))
                        steps.push.apply(steps, P.sharedArgvs(p, root.shared.servers, root.shared.dot) ?? []);
                if (steps.length) { root.busyUuid = "*"; root.queue = steps; root.next(); }
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            // 126: the password dialog dismissed (pkexec)
            if (code !== 0) {
                if (code !== 126) root.error = runErr.text.trim().split("\n").pop().replace(/^Error:\s*/, "") || "nmcli: " + code;
                root.errorUuid = root.busyUuid;
                root.queue = [];
            }
            root.next();
        }
    }
    // per-profile mode only: the Wi-Fi changed → read it (and give it the shared DNS)
    Connections {
        target: Network
        enabled: root.perProfile
        function onWifiSsidChanged() { root.load(); }
    }
    Component.onCompleted: if (perProfile) load()
}
