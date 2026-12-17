pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/localsend.js" as LS
import "../lib/proc.js" as Proc

// 6.131.1: LAN file sharing that LocalSend devices understand (lib/localsend.js, scripts/localsend.py).
// Devices are looked for only while the launcher's "/lan" is open (a few seconds of multicast, again on
// demand); one send at a time, its result in a notification.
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
                if (r && r.t === "device") root.devices = LS.addDevice(root.devices, r);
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
}
