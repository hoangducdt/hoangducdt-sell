pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/onedrivesell.js" as S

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
    // sign-in inside the daemon: it answers with Microsoft's page and a code; the page opens in the browser,
    // the code shows in Settings (and is copied); the end comes as a "login" event
    function login(): void { send("login", ""); }
    function openLoginPage(): void { if (model.login && model.login.url) Qt.openUrlExternally(model.login.url); }
    function copyLoginCode(): void { if (model.login) Clipboard.copyText(model.login.code); }

    function _line(line: string): void {
        const o = S.parseLine(line);
        if (!o) return;
        if (o.event) {
            const before = model;
            model = S.applyEvent(model, o);
            // the queue counts come with status only: ask again when a send / sync ends or a transfer starts / ends
            if (o.event === "sent" || o.event === "synced" || S.transferBoundary(before, o)) refresh();
            return;
        }
        const cmd = _pending[o.id];
        delete _pending[o.id];
        if (cmd === "status") {
            if (o.ok) model = S.fromStatus(o.result);
            return;
        }
        if (cmd === undefined || cmd === "subscribe") return;
        if (cmd === "login") {
            if (o.ok && o.result && o.result.code) {
                model = Object.assign({}, model, { login: { url: o.result.url, code: o.result.code }, loginResult: "" });
                Clipboard.copyText(o.result.code);
                if (o.result.url) Qt.openUrlExternally(o.result.url);
                message = "";
            } else if (!o.ok) {
                model = Object.assign({}, model, { loginResult: "failed" });
            }
            return;
        }
        messageOk = !!o.ok;
        message = o.ok ? (o.result && o.result.kept ? I18n.tr("Đã giải phóng, trừ tệp đang sửa chưa tải lên")
                          : cmd === "confirmDeletes" ? I18n.tr("Đã cho phép xoá %1 mục trên mây").arg(o.result.confirmed)
                          : cmd === "retry" ? I18n.tr("Thử lại %1 thao tác").arg(o.result.retried) : "")
                       : I18n.tr("Chưa làm được, thử lại sau");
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
    // installed: at start, and again each time Settings opens (installed while the shell runs)
    Process {
        id: which
        running: true
        command: ["sh", "-c", "command -v sell-onedrive >/dev/null"]
        onExited: code => root.installed = code === 0
    }
    Connections {
        target: ShellState
        function onSettingsOpenChanged() { if (ShellState.settingsOpen && !root.installed) which.running = true; }
    }
}
