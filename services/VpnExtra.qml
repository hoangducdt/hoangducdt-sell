pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/vpnextra.js" as V
import "../lib/globaldns.js" as G
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property var proxies: Config.get("network.vpnProxy", ({}))
    readonly property string want: {
        const p = V.proxyFor(Network.vpns, root.proxies);
        return V.parseProxy(p) ? p : V.baseProxy(root.base);
    }
    readonly property var base: Config.get("network.proxy", ({}))
    readonly property bool managed: V.MODES.indexOf(root.base.mode) >= 0
    readonly property bool byVpn: V.parseProxy(V.proxyFor(Network.vpns, root.proxies)) ? true : false
    property string liveMode: "none"
    function setBase(patch: var): void { Config.set("network.proxy", Object.assign({}, root.base, patch)); }
    function readMode(): void { modeProc.running = true; sync(); }
    Process {
        id: modeProc
        command: Proc.run(["gsettings", "get", "org.gnome.system.proxy", "mode"])
        stdout: StdioCollector { onStreamFinished: { const m = text.trim().replace(/^'|'$/g, ""); root.liveMode = V.MODES.indexOf(m) >= 0 ? m : "none"; } }
    }
    property bool loaded: false
    property string applied: ""
    property string prevMode: "none"
    property string error: ""
    property var dnsOf: ({})
    property var queue: []
    property string doing: ""
    property bool partial: false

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
        if (!root.loaded || (root.want === root.applied && !root.partial) || runner.running || getter.running) return;
        root.error = "";
        if (root.want && !root.applied && !root.partial) { getter.running = true; return; }
        root.apply();
    }
    function apply(): void {
        const target = root.want;
        root.queue = target ? V.targetArgvs(target, root.managed) : [V.proxyOffArgv(root.prevMode)];
        root.doing = target;
        root.partial = true;
        root._store();
        root.next();
    }
    function _store(): void { stateView.setText(JSON.stringify({ applied: root.applied, prev: root.prevMode, partial: root.partial }) + "\n"); }
    function next(): void {
        if (!root.queue.length) {
            root.applied = root.doing;
            root.partial = false;
            root._store();
            root.sync();
            return;
        }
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
                root.partial = s.partial === true;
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
            if (code !== 0) { root.error = "gsettings: " + code; return; }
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
    readonly property string dnsDev: Network.primary?.dev ?? ""
    readonly property string dnsCustom: Config.get("network.dnsCustom", "")
    property string dnsNow: ""
    property bool dnsRead: false
    property string dnsError: ""
    property bool dnsHelper: false
    property string dnsGlobalText: ""
    readonly property var dnsGlobal: G.parse(dnsGlobalText)
    property string dnsResolvedText: ""
    readonly property var dnsResolved: G.resolved(dnsResolvedText)
    readonly property bool dnsNotApplied: !NetProfiles.perProfile && G.notApplied(dnsGlobal, dnsResolved)
    readonly property bool dnsSharedAvail: dnsGlobal.exists || dnsHelper || NetProfiles.perProfile
    readonly property bool dnsGlobalMode: dnsSharedAvail
    readonly property var dnsSharedServers: NetProfiles.perProfile ? NetProfiles.shared.servers : dnsGlobal.servers
    readonly property string dnsChoice: dnsGlobalMode ? G.choice(dnsSharedServers, dnsCustom)
                                                      : dnsRead ? V.dnsCurrent(dnsNow, dnsCustom) : ""
    readonly property var dnsFallbacks: dnsGlobalMode ? G.fallbacks(dnsSharedServers) : []
    readonly property string dnsShown: dnsGlobalMode ? dnsSharedText + _dnsState : dnsNow
    readonly property string _dnsState: NetProfiles.perProfile || !dnsGlobal.exists || !dnsResolved ? ""
        : dnsNotApplied ? " · " + I18n.tr("chưa áp dụng")
        : dnsResolved.dot === null ? "" : " · " + (dnsResolved.dot > 0 ? I18n.tr("DoT: bật") : I18n.tr("DoT: tắt"))
    readonly property string dnsSharedText: {
        const d = G.describe(dnsSharedServers);
        if (!d) return dnsSharedServers.join(", ");
        const name = id => (V.DNS_PRESETS.find(p => p.id === id) || { label: id }).label;
        return name(d.lead) + (d.fallbacks.length ? " · " + I18n.tr("dự phòng: %1").arg(d.fallbacks.map(name).join(", ")) : "");
    }
    readonly property bool dnsBusy: devDnsProc.running || devDnsSet.running || globalDnsSet.running || NetProfiles.busyUuid === "*"
    onDnsDevChanged: { dnsRead = false; if (dnsDev) readDevDns(); }
    function readDevDns(): void {
        globalDnsFile.reload();
        readResolved();
        const argv = V.dnsDevShowArgv(dnsDev);
        if (!argv || devDnsProc.running) return;
        devDnsProc.command = Proc.run(argv);
        devDnsProc.running = true;
    }
    function switchDns(id: string): string {
        if (dnsBusy) return I18n.tr("Đang đổi DNS…");
        if (dnsGlobalMode) return _switchGlobal(id);
        const servers = V.dnsServersOf(id, dnsCustom);
        if (servers === null) return id === "custom" ? I18n.tr("Chưa đặt DNS tuỳ chỉnh hợp lệ (Cài đặt → Mạng & Bluetooth)") : "auto | cloudflare | google | quad9 | adguard | custom";
        const argv = V.dnsApplyArgv(dnsDev, servers);
        if (!argv) return I18n.tr("Không có kết nối mạng");
        dnsError = "";
        devDnsSet.command = Proc.run(argv);
        devDnsSet.running = true;
        return "";
    }
    function _switchGlobal(id: string): string {
        if (NetProfiles.perProfile) {
            const servers = G.next(id, NetProfiles.shared.servers, dnsCustom);
            if (servers === null) return id === "custom" ? I18n.tr("Chưa đặt DNS tuỳ chỉnh hợp lệ (Cài đặt → Mạng & Bluetooth)") : "auto | cloudflare | google | quad9 | adguard | custom";
            dnsError = "";
            return NetProfiles.setShared(servers, NetProfiles.shared.dot);
        }
        if (!dnsHelper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        if (!dnsGlobal.ours) return I18n.tr("%1 không do shell hay bộ cài ghi: sửa tay tệp đó").arg(G.PATH);
        const servers = G.next(id, dnsGlobal.servers, dnsCustom);
        if (servers === null) return id === "custom" ? I18n.tr("Chưa đặt DNS tuỳ chỉnh hợp lệ (Cài đặt → Mạng & Bluetooth)") : "auto | cloudflare | google | quad9 | adguard | custom";
        dnsError = "";
        _runGlobal(G.argv(servers, dnsGlobal.dot));
        return "";
    }
    function setDnsFallbacks(ids: var): string {
        if (dnsBusy) return I18n.tr("Đang đổi DNS…");
        if (!dnsGlobalMode) return I18n.tr("DNS dự phòng chỉ dùng được với DNS chung cho mọi kết nối");
        const servers = G.withFallbacks(dnsSharedServers, ids);
        if (servers === null) return I18n.tr("Chọn một nhà cung cấp DNS chính trước");
        if (NetProfiles.perProfile) { dnsError = ""; return NetProfiles.setShared(servers, NetProfiles.shared.dot); }
        if (!dnsHelper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        if (!dnsGlobal.ours) return I18n.tr("%1 không do shell hay bộ cài ghi: sửa tay tệp đó").arg(G.PATH);
        dnsError = "";
        _runGlobal(G.argv(servers, dnsGlobal.dot));
        return "";
    }
    function reapplyDns(): string {
        if (dnsBusy) return I18n.tr("Đang đổi DNS…");
        if (!dnsHelper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        if (!dnsGlobal.ours) return I18n.tr("%1 không do shell hay bộ cài ghi: sửa tay tệp đó").arg(G.PATH);
        if (!dnsGlobal.servers.length) return "";
        dnsError = "";
        _runGlobal(G.argv(dnsGlobal.servers, dnsGlobal.dot));
        return "";
    }
    function _runGlobal(argv: var): void {
        globalDnsSet.sent = argv;
        globalDnsSet.command = Proc.run(argv);
        globalDnsSet.running = true;
    }
    function _saveForInstaller(argv: var): void {
        const o = argv[2] === "clear" ? G.dotOptions([], null) : G.dotOptions(String(argv[3]).split(","), Number(argv[4]));
        DotOptions.set(Object.keys(o).map(k => k + "=" + o[k]));
    }
    function readResolved(): void {
        if (!resolvedProbe.running) resolvedProbe.running = true;
    }
    Process {
        id: resolvedProbe
        command: ["resolvectl", "status", "--no-pager"]
        stdout: StdioCollector { id: resolvedOut }
        onExited: code => root.dnsResolvedText = code === 0 ? resolvedOut.text : ""
    }
    Process {
        id: helperProbe
        running: true
        command: ["sh", "-c", '[ -x "$1" ]', "sh", G.HELPER]
        onExited: code => root.dnsHelper = code === 0
    }
    FileView {
        id: globalDnsFile
        path: G.PATH
        watchChanges: true
        printErrors: false
        onFileChanged: reload()
        onLoaded: { root.dnsGlobalText = text(); root.readResolved(); }
        onLoadFailed: root.dnsGlobalText = ""
    }
    Process {
        id: globalDnsSet
        property var sent: []
        stderr: StdioCollector { id: globalDnsErr }
        onExited: code => {
            if (code === 0 && sent.length) root._saveForInstaller(sent);
            if (code !== 0 && code !== 126) root.dnsError = globalDnsErr.text.trim().split("\n").pop() || ("nm-dns: " + code);
            globalDnsFile.reload();
            root.readResolved();
        }
    }
    Process {
        id: devDnsProc
        stdout: StdioCollector { id: devDnsOut }
        onExited: code => { root.dnsNow = code === 0 ? V.dnsText(devDnsOut.text) : ""; root.dnsRead = code === 0; }
    }
    Process {
        id: devDnsSet
        stderr: StdioCollector { id: devDnsErr }
        onExited: code => {
            if (code !== 0) root.dnsError = devDnsErr.text.trim().split("\n").pop() || ("nmcli: " + code);
            root.readDevDns();
        }
    }
}
