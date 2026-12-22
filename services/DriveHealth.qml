pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.components
import "../lib/drivehealth.js" as H
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property bool on: Config.get("drives.healthNotify", true) === true
    property var drives: []
    property var seen: ({})
    property bool loaded: false

    function refresh(): void { reader.rerun(); }
    function judge(): void {
        if (!on || !loaded) return;
        const r = H.step(seen, drives);
        if (JSON.stringify(r.seen) !== JSON.stringify(seen)) { seen = r.seen; store.setText(JSON.stringify(r.seen)); }
        for (const d of r.notices)
            Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Ổ đĩa sắp hỏng"),
                d.name + (d.dev ? " (" + d.dev + ")" : "") + ": " + d.reasons.map(x => I18n.tr(H.REASONS[x])).join(" · ") + ". " + I18n.tr("Sao lưu dữ liệu trên ổ này ngay."),
                { urgency: "critical", icon: "drive-harddisk" }));
    }
    onOnChanged: judge()

    RerunProcess {
        id: reader
        command: Proc.run(H.ARGV)
        stdout: StdioCollector {
            onStreamFinished: {
                root.drives = H.parse(text);
                root.judge();
            }
        }
    }
    Timer { running: root.on; interval: 120000; onTriggered: root.refresh() }
    Timer { running: root.on; interval: 21600000; repeat: true; onTriggered: root.refresh() }
    FileView {
        id: store
        path: Paths.stateDir + "/drive-health.json"
        printErrors: false
        atomicWrites: true
        onLoaded: { root.seen = H.parseSeen(text()); root.loaded = true; root.judge(); }
        onLoadFailed: { root.loaded = true; root.judge(); }
    }
}
