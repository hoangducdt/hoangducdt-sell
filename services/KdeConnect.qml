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
    function share(id: string): void {
        FilePicker.pick({ title: I18n.tr("Gửi tệp tới điện thoại"), start: "~" }, p => { if (p) root.act(id, "share", p); });
    }

    Process {
        id: lister
        command: ["sh", "-c", K.LIST_SH]
        stdout: StdioCollector {
            onStreamFinished: { const r = K.parse(text); root.available = r.available; root.devices = r.devices; }
        }
    }
    Process {
        id: runner
        stderr: StdioCollector { id: runErr }
        onExited: code => { if (code !== 0) root.error = runErr.text.trim().split("\n").pop() || ("kdeconnect-cli: " + code); }
    }
}
