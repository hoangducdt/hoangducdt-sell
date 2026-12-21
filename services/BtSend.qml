pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/btsend.js" as B
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property string sending: ""
    readonly property bool busy: proc.running

    function send(mac: string, name: string): void {
        if (proc.running) return;
        FilePicker.pick({ title: I18n.tr("Gửi tệp qua Bluetooth tới %1").arg(name), start: "~" }, p => root.sendFile(mac, name, p));
    }
    function sendFile(mac: string, name: string, file: string): void {
        const a = B.argv(Quickshell.shellDir + "/scripts/bt-sendfile.sh", mac, file);
        if (!a || proc.running) return;
        proc.name = name;
        proc.file = file.split("/").pop();
        sending = mac;
        proc.command = Proc.guarded(a);
        proc.running = true;
        Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đang gửi qua Bluetooth"), I18n.tr("%1 → %2 — chấp nhận trên thiết bị").arg(proc.file).arg(name), { icon: "bluetooth" }));
    }
    Process {
        id: proc
        property string name: ""
        property string file: ""
        stdout: StdioCollector { id: out }
        onExited: {
            root.sending = "";
            const r = B.parse(out.text);
            const body = r.ok ? proc.file + " → " + proc.name : (r.reason ? I18n.tr(B.REASONS[r.reason]) : r.text || I18n.tr("Gửi không thành công"));
            Quickshell.execDetached(Proc.notifyArgv(r.ok ? I18n.tr("Đã gửi qua Bluetooth") : I18n.tr("Không gửi được qua Bluetooth"), body, { icon: r.ok ? "bluetooth" : "bluetooth_disabled" }));
        }
    }
}
