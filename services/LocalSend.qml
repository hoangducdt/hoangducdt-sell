pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/localsend.js" as LS
import "../lib/proc.js" as Proc
import "../lib/reveal.js" as Rv

// 6.131.1: LAN file sharing that LocalSend devices understand (lib/localsend.js, scripts/localsend.py).
// Devices are looked for only while the launcher's "/lan" is open (a few seconds of multicast, again on
// demand); one send at a time, its result in a notification. 6.131.2: receiving (localsend.receive, off by
// default) runs the helper's server while on; every transfer is asked in a notification (Nhận / Từ chối,
// no answer = refused), files go to localsend.folder ("" = the Downloads folder).
Singleton {
    id: root

    property var devices: []          // [{ ip, alias, deviceType, deviceModel, port, protocol, fingerprint }]
    readonly property bool scanning: finder.running
    property bool scanned: false
    readonly property bool sending: sender.running
    property string target: ""        // the alias being sent to
    property real progress: 0         // 0..1
    property var result: null         // the last { t: "done" } / { t: "error", code }

    readonly property string alias: Config.get("localsend.alias", "")
    readonly property bool receiveOn: Config.get("localsend.receive", false)
    readonly property string folder: Config.get("localsend.folder", "")
    readonly property bool receiving: server.running
    property string myFingerprint: ""     // (our own server, left out of the device list)
    property string serverError: ""

    onReceiveOnChanged: restart()
    onAliasChanged: if (server.running) restart()
    onFolderChanged: if (server.running) restart()
    Component.onCompleted: restart()
    function restart(): void {
        server.running = false;
        serverError = "";
        if (receiveOn) restartLater.restart();
    }
    Timer { id: restartLater; interval: 300; onTriggered: if (root.receiveOn && !server.running) { server.stdinEnabled = true; server.running = true; } }

    function scan(): void {
        if (finder.running) return;
        devices = [];
        finder.command = LS.discoverArgv(Quickshell.shellDir, LS.DISCOVER_SECONDS, alias);
        finder.running = true;
    }
    function ensure(): void { if (!scanned && !finder.running) scan(); }
    function drop(): void { if (!finder.running) { devices = []; scanned = false; } }

    // "" = started; otherwise why not
    function send(dev: var, files: var): string {
        if (sender.running) return "busy";
        const argv = LS.sendArgv(Quickshell.shellDir, dev, alias, files);
        if (!argv) return "bad-file";
        target = dev.alias || dev.ip;
        progress = 0;
        result = null;
        sender.command = argv;
        sender.running = true;
        notify(I18n.tr("Đang gửi tới %1…").arg(target), files.length === 1 ? String(files[0]).replace(/^.*\//, "") : I18n.tr("%1 tệp").arg(files.length), "document-send");
        return "";
    }
    // Pick files (zenity), then send them
    function pickAndSend(dev: var): void {
        FilePicker.pick({ title: I18n.tr("Gửi tới %1").arg(dev.alias) }, path => { if (path) root.send(dev, [path]); });
    }
    function notify(summary: string, body: string, icon: string): void {
        Quickshell.execDetached(Proc.notifyArgv(summary, body, { icon }));
    }

    Process {
        id: finder
        stdout: SplitParser {
            onRead: line => {
                const r = LS.parseLine(line);
                if (r && r.t === "device" && r.fingerprint !== root.myFingerprint) root.devices = LS.addDevice(root.devices, r);
            }
        }
        onExited: root.scanned = true
    }
    Process {
        id: sender
        stdout: SplitParser {
            onRead: line => {
                const r = LS.parseLine(line);
                if (!r) return;
                if (r.t === "progress") root.progress = r.total > 0 ? r.sent / r.total : 1;
                else if (r.t === "done" || r.t === "error") root.result = r;
            }
        }
        onExited: {
            const r = root.result;
            if (r && r.t === "done") root.notify(I18n.tr("Đã gửi tới %1").arg(root.target), "", "document-send");
            else root.notify(I18n.tr("Không gửi được tới %1").arg(root.target), I18n.tr(LS.errorLabel(r ? r.code : "")), "dialog-error");
        }
    }

    Process {
        id: server
        command: LS.receiveArgv(Quickshell.shellDir, root.alias, root.folder, Paths.stateDir)
        stdinEnabled: true
        stdout: SplitParser {
            onRead: line => {
                const r = LS.parseLine(line);
                if (!r) return;
                if (r.t === "ready") root.myFingerprint = r.fingerprint;
                else if (r.t === "ask") root.ask(r);
                else if (r.t === "expired") root.expire(r.id);
                else if (r.t === "finished") { root.received = r; doneNote.running = true; }
                else if (r.t === "cancelled") root.notify(I18n.tr("Bên gửi đã huỷ"), "", "dialog-information");
                else if ((r.t === "error" || r.t === "warn") && r.code === "port") root.serverError = I18n.tr("Cổng 53317 đang bận (LocalSend đang chạy?)");
            }
        }
        onExited: code => { if (root.receiveOn && code !== 0 && !root.serverError) root.serverError = I18n.tr("Máy nhận dừng (mã %1)").arg(code); }
    }
    // Audit 10 R1#1: one Process per ask, its answer names its own ask (LS.askArgv) — a shared asker
    // answered the newest ask, so "Accept" on an expired notification took another device's files.
    property var askers: ({})
    function ask(a: var): void {
        const argv = LS.askArgv(a.id, Proc.notifyArgv(I18n.tr("%1 muốn gửi %2 tệp").arg(LS.askAlias(a, Rv.reveal)).arg(a.files.length), LS.askBody(a, Rv.reveal),
                                        { urgency: "critical", icon: "document-save", actions: ["accept=" + I18n.tr("Nhận"), "reject=" + I18n.tr("Từ chối")] }));
        if (!argv) return;
        const m = Object.assign({}, askers);
        m[a.id] = askProc.createObject(root, { askId: a.id, command: Proc.guarded(argv) });
        askers = m;
    }
    // the receiver gave up on that ask (no answer in time): its buttons stop answering anything
    function expire(id: string): void {
        const p = askers[id];
        if (p) p.running = false;
    }
    function forget(id: string): void {
        const m = Object.assign({}, askers);
        delete m[id];
        askers = m;
    }
    Component {
        id: askProc
        Process {
            id: ap
            property string askId: ""
            running: true
            stdout: StdioCollector {
                onStreamFinished: {
                    const line = LS.answerLine(text);
                    if (line && server.running) server.write(line);
                }
            }
            onExited: { root.forget(ap.askId); ap.destroy(); }
        }
    }
    property var received: null
    Process {
        id: doneNote
        command: Proc.run(Proc.notifyArgv(I18n.tr("Đã nhận %1 tệp").arg(root.received ? root.received.count : 0), root.received ? root.received.dir : "",
                                 { icon: "document-save", actions: ["open=" + I18n.tr("Mở thư mục")] }))
        stdout: StdioCollector {
            onStreamFinished: if (text.trim() === "open" && root.received) Quickshell.execDetached(["xdg-open", root.received.dir]);
        }
    }
}
