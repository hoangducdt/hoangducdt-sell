pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/vpnextra.js" as V
import "../lib/globaldns.js" as G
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
    // ── 6.101: quick DNS (network popup, Settings → Network, command palette) ──
    // NetworkManager's global DNS (lib/globaldns.js) once the root helper nm-dns is installed or the
    // file is there (the system installer writes it): one DNS for every connection, Wi-Fi too — it
    // overrides every profile's, so the profile in use is changed only without it.
    readonly property string dnsDev: Network.primary?.dev ?? ""
    readonly property string dnsCustom: Config.get("network.dnsCustom", "")
    property string dnsNow: ""            // the servers the profile in use sets ("" = the network's)
    property bool dnsRead: false
    property string dnsError: ""
    property bool dnsHelper: false        // /usr/lib/hoangducdt/nm-dns installed
    property string dnsGlobalText: ""
    readonly property var dnsGlobal: G.parse(dnsGlobalText)
    // what systemd-resolved really uses (audit 11 R4#1: the file alone said nothing about it) — null when
    // resolved is not in use
    property string dnsResolvedText: ""
    readonly property var dnsResolved: G.resolved(dnsResolvedText)
    // the shared choice is in the file but resolved does not use it (an install from before the fix)
    readonly property bool dnsNotApplied: !NetProfiles.perProfile && G.notApplied(dnsGlobal, dnsResolved)
    // a shared DNS for every network: the global file, or (6.156.1) once a network keeps its own, the
    // shared servers written into each other profile (services/NetProfiles.qml)
    readonly property bool dnsSharedAvail: dnsGlobal.exists || dnsHelper || NetProfiles.perProfile
    readonly property bool dnsGlobalMode: dnsSharedAvail
    readonly property var dnsSharedServers: NetProfiles.perProfile ? NetProfiles.shared.servers : dnsGlobal.servers
    readonly property string dnsChoice: dnsGlobalMode ? G.choice(dnsSharedServers, dnsCustom)
                                                      : dnsRead ? V.dnsCurrent(dnsNow, dnsCustom) : ""
    // the backup providers after the main one (shared DNS only — the installer's DNS_FALLBACK)
    readonly property var dnsFallbacks: dnsGlobalMode ? G.fallbacks(dnsSharedServers) : []
    // what the DNS is now, to show ("" = the network's own)
    readonly property string dnsShown: dnsGlobalMode ? dnsSharedText + _dnsState : dnsNow
    readonly property string _dnsState: NetProfiles.perProfile || !dnsGlobal.exists || !dnsResolved ? ""
        : dnsNotApplied ? " · " + I18n.tr("chưa áp dụng")
        : dnsResolved.dot === null ? "" : " · " + (dnsResolved.dot > 0 ? I18n.tr("DoT: bật") : I18n.tr("DoT: tắt"))
    // the shared DNS by provider name ("Cloudflare · dự phòng: Google, Quad9"), else its servers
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
    // id: auto | cloudflare | google | quad9 | adguard | custom → "" or why not
    function switchDns(id: string): string {
        if (dnsBusy) return I18n.tr("Đang đổi DNS…");
        if (dnsGlobalMode) return _switchGlobal(id);
        const servers = V.dnsServersOf(id, dnsCustom);
        if (servers === null) return id === "custom" ? I18n.tr("Chưa đặt DNS tuỳ chỉnh hợp lệ (Cài đặt → Mạng)") : "auto | cloudflare | google | quad9 | adguard | custom";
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
            if (servers === null) return id === "custom" ? I18n.tr("Chưa đặt DNS tuỳ chỉnh hợp lệ (Cài đặt → Mạng)") : "auto | cloudflare | google | quad9 | adguard | custom";
            dnsError = "";
            return NetProfiles.setShared(servers, NetProfiles.shared.dot);
        }
        if (!dnsHelper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        if (!dnsGlobal.ours) return I18n.tr("%1 không do shell hay bộ cài ghi: sửa tay tệp đó").arg(G.PATH);
        const servers = G.next(id, dnsGlobal.servers, dnsCustom);
        if (servers === null) return id === "custom" ? I18n.tr("Chưa đặt DNS tuỳ chỉnh hợp lệ (Cài đặt → Mạng)") : "auto | cloudflare | google | quad9 | adguard | custom";
        dnsError = "";
        _runGlobal(G.argv(servers, dnsGlobal.dot));
        return "";
    }
    // the backup providers, in this order (the main one stays first) → "" or why not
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
    // write the file's choice again (the helper now also writes resolved's drop-in) → "" or why not
    function reapplyDns(): string {
        if (dnsBusy) return I18n.tr("Đang đổi DNS…");
        if (!dnsHelper) return I18n.tr("Chưa cài trợ giúp hệ thống — chạy: %1 --groups login").arg(Quickshell.shellDir + "/scripts/install.sh");
        if (!dnsGlobal.ours) return I18n.tr("%1 không do shell hay bộ cài ghi: sửa tay tệp đó").arg(G.PATH);
        if (!dnsGlobal.servers.length) return "";
        dnsError = "";
        _runGlobal(G.argv(dnsGlobal.servers, dnsGlobal.dot));
        return "";
    }
    // the root helper run; once it is done, the choice saved as the system installer's option too (its
    // --repair / --resume applied the older pick again — audit 11 R1#11)
    function _runGlobal(argv: var): void {
        globalDnsSet.sent = argv;
        globalDnsSet.command = Proc.run(argv);
        globalDnsSet.running = true;
    }
    function _saveForInstaller(argv: var): void {
        const o = argv[2] === "clear" ? G.dotOptions([], null) : G.dotOptions(String(argv[3]).split(","), Number(argv[4]));
        Quickshell.execDetached(["bash", Quickshell.shellDir + "/scripts/dot-options.sh", "set"].concat(Object.keys(o).map(k => k + "=" + o[k])));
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
    // (readable by everyone; missing = no global DNS)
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
            // 126: the password dialog dismissed — nothing to say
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
