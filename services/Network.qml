pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.components
import "../lib/nmcli.js" as Nm
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property string kind: "none"
    property string ssid: ""
    property int strength: 0
    property bool wifiEnabled: true
    readonly property bool connected: kind !== "none"
    property var scanned: []
    readonly property var networks: Nm.withActive(scanned, devices, saved)
    property bool scanning: false
    property string connecting: ""
    property string lastError: ""

    function scan(): void {
        scanning = true;
        listProc.command = Proc.run(["nmcli", "-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY,BSSID", "device", "wifi", "list", "--rescan", "yes"]);
        listProc.running = true;
    }
    property var saved: []
    readonly property var known: saved.map(p => p.ssid)

    function connect(ssid: string, password: string): void {
        if (connProc.running) {
            lastError = I18n.tr("Đang kết nối ") + connecting + I18n.tr(", đợi một chút…");
            return;
        }
        connecting = ssid;
        lastError = "";
        connWatchdog.restart();
        const uuid = Nm.savedUuid(saved, ssid);
        if (!password && uuid) {
            connProc.password = "";
            connProc.command = ["nmcli", "-w", "30", "connection", "up", "uuid", uuid];
            connProc.running = true;
            return;
        }
        connProc.password = password;
        connProc.command = password ? ["nmcli", "-w", "30", "--ask", "device", "wifi", "connect", ssid] : ["nmcli", "-w", "30", "device", "wifi", "connect", ssid];
        connProc.running = true;
    }
    function connectHidden(ssid: string, password: string): string {
        const argv = Nm.hiddenArgv(ssid, password);
        if (!argv) return "invalid";
        if (connProc.running) return "busy";
        connecting = ssid;
        lastError = "";
        connWatchdog.restart();
        connProc.password = password;
        connProc.command = argv;
        connProc.running = true;
        return "";
    }
    function forget(ssid: string): void {
        const uuid = Nm.savedUuid(saved, ssid);
        if (!uuid) return;
        Sounds.play("disconnect");
        forgetProc.command = ["nmcli", "connection", "delete", "uuid", uuid];
        forgetProc.running = true;
    }
    Process {
        id: forgetProc
        stderr: StdioCollector { onStreamFinished: if (text.trim()) root.lastError = text.trim().replace(/^Error:\s*/, "") }
        onExited: { root.refresh(); root.scan(); }
    }
    function shareWifi(ssid: string): void {
        const uuid = Nm.savedUuid(saved, ssid);
        if (!uuid) { lastError = I18n.tr("Mạng này chưa được lưu"); return; }
        if (secretProc.running) return;
        secretProc.ssid = ssid;
        secretProc.command = Proc.run(Nm.wifiSecretArgv(uuid));
        secretProc.running = true;
    }
    Process {
        id: secretProc
        property string ssid: ""
        stdout: StdioCollector { id: secretOut }
        onExited: code => {
            const s = Nm.parseWifiSecret(secretOut.text);
            const qr = code === 0 ? Nm.wifiQr(ssid, s.security, s.password) : "";
            if (!qr) { root.lastError = code === 0 ? I18n.tr("Mạng doanh nghiệp (802.1X): không chia sẻ được bằng QR") : I18n.tr("Không đọc được mật khẩu đã lưu"); return; }
            ShellState.quickCode = qr;
            ShellState.quickTab = 5;
            ShellState.toggle("quickactions", "");
        }
    }
    function disconnect(): void {
        const argv = Nm.wifiDisconnectArgv(devices);
        if (!argv) return;
        Sounds.play("disconnect");
        Quickshell.execDetached(argv);
    }
    function disconnectDevice(dev: string): void {
        Sounds.play("disconnect");
        Quickshell.execDetached(["nmcli", "device", "disconnect", dev]);
    }
    function connectDevice(dev: string): void {
        Sounds.play("connect");
        Quickshell.execDetached(["nmcli", "device", "connect", dev]);
    }
    function setWifi(on: bool): void {
        Sounds.play(on ? "powerOn" : "powerOff");
        wifiEnabled = on;
        Quickshell.execDetached(["nmcli", "radio", "wifi", on ? "on" : "off"]);
    }

    Process {
        id: listProc
        stdout: StdioCollector {
            onStreamFinished: {
                root.scanned = Nm.parseWifiList(text);
                root.scanning = false;
            }
        }
    }
    Timer {
        id: connWatchdog
        interval: 40000
        onTriggered: {
            connProc.running = false;
            root.lastError = I18n.tr("Hết thời gian kết nối ") + root.connecting;
        }
    }
    RerunProcess {
        id: knownProc
        command: ["sh", "-c", 'u=$(nmcli -t -f UUID,TYPE connection show | sed -n "s/:802-11-wireless$//p"); [ -z "$u" ] || nmcli -t -f connection.id,connection.uuid,802-11-wireless.ssid connection show $u']
        stdout: StdioCollector {
            onStreamFinished: root.saved = Nm.parseSavedWifi(text)
        }
    }
    Process {
        id: connProc
        property string password: ""
        stdinEnabled: true
        onStarted: {
            if (password) write(password + "\n");
            password = "";
            stdinEnabled = false;
        }
        stderr: StdioCollector {
            onStreamFinished: if (text.trim()) root.lastError = text.trim().replace(/^Error:\s*/, "")
        }
        onExited: code => {
            connProc.password = "";
            connWatchdog.stop();
            connProc.stdinEnabled = true;
            if (code === 0) {
                root.lastError = "";
                Sounds.play("connect");
            } else if (root.lastError === "") root.lastError = "nmcli: " + code;
            root.connecting = "";
            root.refresh();
            root.scan();
        }
    }

    function icon(): string {
        if (kind === "ethernet") return "lan";
        if (kind === "other") return /^(gsm|cdma|wwan|ppp)$/.test(primary?.via ?? "") ? "signal_cellular_alt" : "vpn_key";
        if (kind !== "wifi") return wifiEnabled ? "wifi_off" : "signal_wifi_off";
        if (strength >= 75) return "network_wifi";
        if (strength >= 50) return "network_wifi_3_bar";
        if (strength >= 25) return "network_wifi_2_bar";
        return "network_wifi_1_bar";
    }

    function refresh(): void {
        devProc.rerun();
        meteredProc.rerun();
        radioProc.rerun();
        connectivityProc.rerun();
        if (ShellState.openPanel === "network" || ShellState.settingsOpen) knownProc.rerun();
    }

    property var vpns: []
    readonly property var activeVpn: vpns.find(v => v.active) ?? null
    property string preferredVpn: ""
    property var vpnQueue: []
    property string vpnError: ""
    readonly property bool vpnBusy: vpnProc.running
    function toggleVpn(): void {
        if (vpnProc.running) return;
        vpnError = "";
        if (!activeVpn && vpns.length) preferredVpn = (vpns.find(v => v.uuid === preferredVpn) ?? vpns[0]).uuid;
        vpnQueue = Nm.vpnToggle(vpns, preferredVpn);
        runVpnQueue();
    }
    function vpnRun(argv: var): void {
        if (!argv || vpnProc.running) return;
        vpnError = "";
        vpnQueue = [argv];
        runVpnQueue();
    }
    function vpnRunAll(list: var): void {
        if (!list || !list.length || vpnProc.running) return;
        vpnError = "";
        vpnQueue = list;
        runVpnQueue();
    }
    function vpnUp(uuid: string): void { preferredVpn = uuid; vpnRun(Nm.vpnUpArgv(uuid)); }
    function vpnDown(uuid: string): void { vpnRun(Nm.vpnDownArgv(uuid)); }
    function vpnDelete(uuid: string): void { vpnRun(Nm.vpnDeleteArgv(uuid)); }
    function vpnImport(file: string): void { vpnRun(Nm.vpnImportArgv(file)); }
    function runVpnQueue(): void {
        if (!vpnQueue.length) { refresh(); return; }
        vpnProc.command = vpnQueue[0];
        vpnQueue = vpnQueue.slice(1);
        vpnProc.running = true;
    }
    Process {
        id: vpnProc
        stderr: StdioCollector { id: vpnErr }
        onExited: code => {
            if (code !== 0) { root.vpnError = vpnErr.text.trim().split("\n").pop() || "nmcli: " + code; root.vpnQueue = []; }
            root.runVpnQueue();
        }
    }

    property var devices: []
    property var primary: null
    readonly property string wifiSsid: devices.find(d => d.type === "wifi" && d.connected)?.conn ?? ""
    RerunProcess {
        id: devProc

        command: ["sh", "-c", "nmcli -t -f DEVICE,TYPE,STATE,CONNECTION device; echo @@; ip -o route show default 2>/dev/null; echo @@VPN; nmcli -t -f NAME,UUID,TYPE,ACTIVE connection show"]
        stdout: StdioCollector {
            onStreamFinished: {
                const v = text.indexOf("@@VPN");
                root.vpns = v >= 0 ? Nm.parseVpns(text.slice(v + 5)) : [];
                const at = text.indexOf("@@");
                root.devices = Nm.parseDevices(text.slice(0, Math.max(0, at)));
                root.primary = Nm.primaryDevice(root.devices, text.slice(at + 2));
                root.kind = root.primary ? root.primary.type : "none";
                root.ssid = root.primary ? root.primary.conn : "";
                if (root.wifiSsid) wifiProc.rerun();
            }
        }
    }

    RerunProcess {
        id: wifiProc

        command: Proc.run(["nmcli", "-t", "-f", "ACTIVE,SIGNAL", "device", "wifi", "list", "--rescan", "no"])
        stdout: StdioCollector {
            onStreamFinished: {
                const act = text.trim().split("\n").find(l => l.startsWith("yes:"));
                root.strength = act ? parseInt(act.split(":")[1]) || 0 : 0;
            }
        }
    }

    RerunProcess {
        id: radioProc
        command: Proc.run(["nmcli", "-t", "radio", "wifi"])
        stdout: StdioCollector {
            onStreamFinished: root.wifiEnabled = text.trim() === "enabled"
        }
    }

    property var details: Nm.parseDetails("")
    property var ap: null
    function loadDetails(): void {
        if (!primary) { details = Nm.parseDetails(""); ap = null; return; }
        detailsProc.command = Proc.run(Nm.detailsArgv(primary.dev));
        detailsProc.rerun();
        if (primary.type === "wifi") apProc.rerun(); else ap = null;
    }
    RerunProcess {
        id: detailsProc
        stdout: StdioCollector { onStreamFinished: root.details = Nm.parseDetails(text) }
    }
    RerunProcess {
        id: apProc
        command: Proc.run(Nm.AP_ARGV)
        stdout: StdioCollector { onStreamFinished: root.ap = Nm.activeAp(text) }
    }
    readonly property var detailLines: {
        const d = details, out = [];
        if (ap) out.push(["BSSID", ap.bssid], [I18n.tr("Băng tần"), ap.band + " · " + ap.freq], [I18n.tr("Cường độ"), ap.signal + "% · " + ap.rate]);
        if (d.ip) out.push(["IP", d.ip], [I18n.tr("Mặt nạ mạng"), d.netmask]);
        if (d.gateway) out.push([I18n.tr("Cổng mặc định"), d.gateway]);
        if (d.dns.length) out.push(["DNS", d.dns.join(", ")]);
        if (d.ip6) out.push(["IPv6", d.ip6]);
        if (d.mac) out.push(["MAC", d.mac]);
        return out;
    }

    property string connectivity: "unknown"
    property bool metered: false
    property bool nmAvailable: false
    RerunProcess {
        id: meteredProc
        onExited: code => root.nmAvailable = code === 0
        command: Proc.run(["busctl", "get-property", "org.freedesktop.NetworkManager", "/org/freedesktop/NetworkManager",
                           "org.freedesktop.NetworkManager", "Metered"])
        stdout: StdioCollector { onStreamFinished: root.metered = Nm.meteredOf(text) }
    }
    RerunProcess {
        id: connectivityProc
        command: Proc.run(["nmcli", "networking", "connectivity"])
        stdout: StdioCollector {
            onStreamFinished: {
                const c = text.trim() || "unknown";
                if (Nm.portalNotice(root.connectivity, c)) portalUri.running = true;
                root.connectivity = c;
            }
        }
    }
    Process {
        id: portalUri
        command: Proc.run(["busctl", "get-property", "org.freedesktop.NetworkManager", "/org/freedesktop/NetworkManager",
                           "org.freedesktop.NetworkManager", "ConnectivityCheckUri"])
        stdout: StdioCollector {
            onStreamFinished: { portalNote.url = Nm.checkUri(text); portalNote.running = true; }
        }
    }
    Process {
        id: portalNote
        property string url: ""
        command: Proc.run(Proc.notifyArgv(I18n.tr("Mạng cần đăng nhập"),
            I18n.tr("Wi-Fi này có trang đăng nhập (cổng bắt buộc) trước khi vào Internet."),
            { icon: "network-wireless", actions: url ? ["open=" + I18n.tr("Đăng nhập")] : [] }))
        stdout: StdioCollector {
            onStreamFinished: { if (text.trim() === "open" && portalNote.url) Qt.openUrlExternally(portalNote.url); }
        }
    }

    Process {
        id: monitor
        running: true
        command: Proc.guarded(["nmcli", "monitor"])
        stdout: SplitParser {
            onRead: { debounce.restart(); monitorRestart.failures = 0; }
        }
        property real since: 0
        onStarted: since = Date.now()
        onExited: {
            const r = Proc.restartPlan({ fails: monitorRestart.failures, since: since }, Date.now(), { base: 5000, cap: 60000, max: 5 });
            monitorRestart.failures = r.fails;
            if (r.delay >= 0) { monitorRestart.interval = r.delay; monitorRestart.start(); }
        }
    }
    Timer {
        id: monitorRestart
        property int failures: 0
        onTriggered: monitor.running = true
    }

    Timer {
        id: debounce

        interval: 500
        onTriggered: root.refresh()
    }

    Timer {
        interval: 60000
        running: root.wifiSsid !== ""
        repeat: true
        onTriggered: wifiProc.rerun()
    }
    Component.onCompleted: refresh()
    Connections {
        target: ShellState
        function onOpenPanelChanged() { if (ShellState.openPanel === "network") knownProc.rerun(); }
        function onSettingsOpenChanged() { if (ShellState.settingsOpen) knownProc.rerun(); }
    }
}
