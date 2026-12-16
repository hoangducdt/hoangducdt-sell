pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/firmware.js" as Fw
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

// 6.108: firmware updates through fwupd (lib/firmware.js), read when Settings → System → Firmware opens
// (refresh = also fetch new metadata); an update runs `fwupdmgr update <device>` in a terminal, read again
// after it closes.
Singleton {
    id: root

    property var devices: []             // [{ id, name, vendor, version, update }]
    property int count: 0                // devices with an update
    property bool missing: false         // no fwupdmgr
    property bool loaded: false
    readonly property bool busy: lister.running

    function check(refresh: bool): void {
        if (lister.running) return;
        lister.command = Proc.run(["sh", "-c", Fw.LIST_SH, "sh", refresh ? "1" : "0"]);
        lister.running = true;
    }
    function update(id: string): void {
        const a = Fw.updateArgv(id);
        if (!a || updater.running) return;
        updater.command = Mt.inTerminal(Config.terminal(), I18n.tr("Xong — Enter để đóng cửa sổ này."), a, L.terminalArgv);
        updater.running = true;
    }

    Process {
        id: lister
        stdout: StdioCollector {
            onStreamFinished: {
                const r = Fw.parse(text);
                root.devices = r.devices;
                root.count = r.count;
                root.missing = r.missing;
                root.loaded = true;
            }
        }
    }
    Process {
        id: updater
        onExited: root.check(false)
    }
}
