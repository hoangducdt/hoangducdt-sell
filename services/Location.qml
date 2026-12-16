pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/proc.js" as Proc

// 6.52: the location switch (org.gnome.system.location enabled — what geoclue's agent and the
// portals ask before an app gets the position). available: the schema is installed.
Singleton {
    id: root

    property bool available: false
    property bool enabled: false

    function refresh(): void { if (!reader.running) reader.running = true; }
    function toggle(): void {
        if (!available || setter.running) return;
        setter.command = Proc.run(["gsettings", "set", "org.gnome.system.location", "enabled", enabled ? "false" : "true"]);
        setter.running = true;
    }

    Process {
        id: reader
        running: true
        command: Proc.run(["gsettings", "get", "org.gnome.system.location", "enabled"])
        stdout: StdioCollector {
            onStreamFinished: {
                const t = text.trim();
                root.available = t === "true" || t === "false";
                root.enabled = t === "true";
            }
        }
    }
    Process {
        id: setter
        onExited: root.refresh()
    }
}
