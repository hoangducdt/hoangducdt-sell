pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/onedrivesell.js" as S
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L

// 6.159.8.1: Sell's own OneDrive daemon (docs/6.159-onedrive-daemon.md, lib/onedrivesell.js): one connection
// to its control socket (protocol: docs/6.159.7-onedrive-ipc.md) — subscribed to its events, the status
// asked again on each sync / send and every 15 s, connected again when the daemon restarts. Only when the
// `sell-onedrive` binary is installed.
Singleton {
    id: root

    property bool installed: false
    readonly property bool running: sock.connected
    property var model: S.fromStatus({})
    readonly property var info: S.stateInfo(running ? model.state : "")
    readonly property var transfers: S.transferList(model)
    readonly property bool attention: running && S.attention(model)
    property string message: ""          // the answer to the last command
    property bool messageOk: true
    property string clientId: ""         // ~/.config/hoangducdt/onedrive.json
    readonly property string socketPath: Paths.runtimeDir + S.SOCKET

    property int _id: 0
    property var _pending: ({})          // id → command

    function send(cmd: string, path: string): void {
        if (!sock.connected) return;
        const id = ++_id;
        _pending[id] = cmd;
        sock.write(S.request(cmd, path, id));
        sock.flush();
    }
    function refresh(): void { send("status", ""); }
    function pause(): void { send("pause", ""); }
    function resume(): void { send("resume", ""); }
    function retry(): void { send("retry", ""); }
    function syncNow(): void { send("sync", ""); }
    function confirmDeletes(): void { send("confirmDeletes", ""); }
    function pin(path: string): void { send("pin", path); }
    function unpin(path: string): void { send("unpin", path); }
    function free(path: string): void { send("free", path); }
    function openMount(): void { if (model.mount) Qt.openUrlExternally("file://" + model.mount); }
    // the device-code sign-in needs a terminal (it prints the page and the code)
    function login(): void {
        Quickshell.execDetached(Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), ["sell-onedrive", "login"], L.terminalArgv));
    }
    function setClientId(id: string): bool {
        const v = String(id).trim();
        if (!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(v)) return false;
        let o = {};
        try { o = JSON.parse(cfgFile.text() || "{}"); } catch (e) { o = {}; }
        o.clientId = v;
        cfgFile.setText(JSON.stringify(o, null, 2) + "\n");
        clientId = v;
        return true;
    }

    function _line(line: string): void {
        const o = S.parseLine(line);
        if (!o) return;
        if (o.event) {
            model = S.applyEvent(model, o);
            if (o.event === "sent" || o.event === "synced") refresh();
            return;
        }
        const cmd = _pending[o.id];
        delete _pending[o.id];
        if (cmd === "status") {
            if (o.ok) model = S.fromStatus(o.result);
            return;
        }
        if (cmd === undefined || cmd === "subscribe") return;
        messageOk = !!o.ok;
        message = o.ok ? (o.result && o.result.kept ? I18n.tr("Đã giải phóng, trừ tệp đang sửa chưa tải lên")
                          : cmd === "confirmDeletes" ? I18n.tr("Đã cho phép xoá %1 mục trên mây").arg(o.result.confirmed)
                          : cmd === "retry" ? I18n.tr("Thử lại %1 thao tác").arg(o.result.retried) : "")
                       : (o.error || I18n.tr("Lỗi"));
        refresh();
    }

    Socket {
        id: sock
        path: root.socketPath
        parser: SplitParser { onRead: line => root._line(line) }
        onConnectionStateChanged: {
            if (connected) {
                root._pending = {};
                write(S.request("subscribe", "", 0));
                flush();
                root.refresh();
            } else {
                root.model = S.fromStatus({});
            }
        }
        onError: {} // (the daemon is not running: the timer tries again)
    }
    Timer { // connect when the daemon starts; status now and then (events carry the rest)
        interval: sock.connected ? 15000 : 5000
        repeat: true
        running: root.installed
        triggeredOnStart: true
        onTriggered: sock.connected ? root.refresh() : (sock.connected = true)
    }
    FileView {
        id: cfgFile
        path: Paths.configDir + "/onedrive.json"
        watchChanges: true
        onLoaded: { try { root.clientId = JSON.parse(text() || "{}").clientId || ""; } catch (e) { root.clientId = ""; } }
    }
    Process {
        running: true
        command: ["sh", "-c", "command -v sell-onedrive >/dev/null"]
        onExited: code => root.installed = code === 0
    }
}
