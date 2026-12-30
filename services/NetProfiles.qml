pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.components
import "../lib/netprofile.js" as P
import "../lib/globaldns.js" as G
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property var profiles: []
    readonly property var split: P.split(profiles)
    property string busyUuid: ""
    property string error: ""
    property string errorUuid: ""
    property var queue: []

    readonly property var own: Config.get("network.dnsOwn", [])
    readonly property bool perProfile: own.length > 0
    readonly property var shared: Config.get("network.dnsShared", null) ?? { servers: [], dot: null }
    function isOwn(uuid: string): bool { return own.indexOf(uuid) >= 0; }

    function load(): void { lister.rerun(); }
    function apply(prof: var, form: var, ownDns: bool): bool {
        if (!VpnExtra.dnsSharedAvail) ownDns = true;
        if (!ownDns) { form.v4.dns = prof.v4.dns; form.v6.dns = prof.v6.dns; }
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
    property bool lanHelper: false
    property var link: P.parseLink("")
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

    property var all: []
    property var tried: ({})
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
                if (!root.perProfile || runner.running) return;
                const steps = [];
                for (const p of root.profiles) {
                    if (!p.active || root.isOwn(p.uuid) || !P.needsShared(p, root.shared.servers)) continue;
                    const k = P.autoKey(p, root.shared.servers);
                    if (root.tried[k]) continue;
                    root.tried[k] = true;
                    steps.push.apply(steps, P.sharedArgvs(p, root.shared.servers, root.shared.dot) ?? []);
                }
                if (steps.length) { root.busyUuid = "*"; root.queue = steps; root.next(); }
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => {
            if (code !== 0) {
                if (code !== 126) root.error = runErr.text.trim().split("\n").pop().replace(/^Error:\s*/, "") || "nmcli: " + code;
                root.errorUuid = root.busyUuid;
                root.queue = [];
            }
            root.next();
        }
    }
    Connections {
        target: Network
        enabled: root.perProfile
        function onWifiSsidChanged() { root.load(); }
    }
    Component.onCompleted: if (perProfile) load()
}
