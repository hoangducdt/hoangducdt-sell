pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/proc.js" as Proc
import "../lib/geoclue.js" as Gc

Singleton {
    id: root

    property bool available: false
    property bool enabled: false
    property var users: []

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

    Process {
        id: checker
        command: ["sh", "-c", Gc.CHECK_SH]
        stdout: StdioCollector { onStreamFinished: root.users = Gc.parse(text).apps }
    }
    Timer { id: settle; interval: 400; onTriggered: if (!checker.running) checker.running = true; else settle.restart() }
    Process {
        id: watch
        running: true
        command: Proc.guarded(["gdbus", "monitor", "--system", "--dest", "org.freedesktop.GeoClue2"])
        stdout: SplitParser { onRead: line => { if (Gc.isChange(line)) settle.restart(); } }
        property var st: ({ fails: 0, since: 0 })
        onStarted: { st = { fails: st.fails, since: Date.now() }; settle.restart(); }
        onExited: {
            const r = Proc.restartPlan(st, Date.now(), { base: 15000, cap: 15000, max: 5 });
            st = { fails: r.fails, since: st.since };
            if (r.delay >= 0) retry.start();
        }
    }
    Timer { id: retry; interval: 15000; onTriggered: watch.running = true }
}
