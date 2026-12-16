pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/kdeconnect.js" as K
import "../lib/proc.js" as Proc

// 6.29: phones paired over KDE Connect (lib/kdeconnect.js): read when the system panel opens (refresh),
// nothing in the background. Ping / ring (find my phone) / send a file.
Singleton {
    id: root

    property bool available: false
    property var devices: []     // [{ id, name, online, battery, charging }]
    property string error: ""

    function refresh(): void { if (!lister.running) lister.running = true; }
    function act(id: string, kind: string, file: string): void {
        const argv = K.actionArgv(id, kind, file);
        if (!argv || runner.running) return;
        error = "";
        runner.command = Proc.run(argv);
        runner.running = true;
    }
    // 6.77: text, a link or a file path (lib/kdeconnect.js sendArgv picks --share / --share-text);
    // no id = the first phone online (the list is read first when it was never read). → "" or why not
    property var pendingSend: null
    property bool listed: false      // the device list was read at least once
    function send(id: string, payload: string): string {
        if (!id && !listed && pendingSend === null) { pendingSend = payload; refresh(); return ""; }
        const to = id || K.firstOnline(devices);
        if (!to) return I18n.tr("Không có điện thoại nào đang kết nối");
        const argv = K.sendArgv(to, payload);
        if (!argv) return I18n.tr("Không có gì để gửi");
        if (runner.running) return I18n.tr("Đang gửi…");
        error = "";
        runner.sent = payload.trim().slice(0, 120);
        runner.command = Proc.run(argv);
        runner.running = true;
        return "";
    }
    // 6.100: find my phone — ring (or ping) the named phone, or the first online; the list is read again
    // first (a phone may have come or gone since). → "" or why not
    property string pendingFind: ""
    property string pendingFindId: ""
    function find(id: string, kind: string): string {
        if (kind !== "ring" && kind !== "ping") return "ring | ping";
        if (!listed || !id) {
            pendingFind = kind; pendingFindId = id;
            refresh();
            return "";
        }
        return findNow(id, kind);
    }
    function findNow(id: string, kind: string): string {
        const t = K.findTarget(devices, id);
        if (!t) {
            const e = available ? I18n.tr("Không có điện thoại nào đang kết nối") : I18n.tr("Chưa cài KDE Connect");
            Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Tìm điện thoại"), e, { icon: "phonelink_erase" }));
            return e;
        }
        act(t.id, kind, "");
        if (kind === "ring") Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đang đổ chuông %1").arg(t.name), I18n.tr("Tắt chuông trên điện thoại"), { icon: "ring_volume" }));
        return "";
    }
    // the clipboard's text (a link stays a link) to the phone
    function sendClipboard(id: string): void { clip.to = id; clip.running = true; }
    Process {
        id: clip
        property string to: ""
        command: Proc.run(["wl-paste", "-n", "-t", "text"])
        stdout: StdioCollector { onStreamFinished: { const e = root.send(clip.to, text); if (e) root.error = e; } }
    }
    function share(id: string): void {
        FilePicker.pick({ title: I18n.tr("Gửi tệp tới điện thoại"), start: "~" }, p => { if (p) root.act(id, "share", p); });
    }

    Process {
        id: lister
        command: ["sh", "-c", K.LIST_SH]
        stdout: StdioCollector {
            onStreamFinished: {
                const r = K.parse(text); root.available = r.available; root.devices = r.devices; root.listed = true;
                if (root.pendingFind) { const k = root.pendingFind; root.pendingFind = ""; root.findNow(root.pendingFindId, k); }
                if (root.pendingSend !== null) { const p = root.pendingSend; root.pendingSend = null; const to = K.firstOnline(root.devices); const e = to ? root.send(to, p) : I18n.tr("Không có điện thoại nào đang kết nối"); if (e) root.error = e; }
            }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        property string sent: ""      // 6.77: what a send carried (told on success)
        onRunningChanged: if (running) { const t = sent; sent = ""; sentNow = t; }
        property string sentNow: ""
        onExited: code => {
            if (code !== 0) root.error = runErr.text.trim().split("\n").pop() || ("kdeconnect-cli: " + code);
            else if (runner.sentNow) Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Đã gửi tới điện thoại"), runner.sentNow, { icon: "smartphone" }));
            runner.sentNow = "";
        }
    }
}
