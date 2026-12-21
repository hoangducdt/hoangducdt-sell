pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/journal.js" as J
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property int prio: prioOnce >= 0 ? prioOnce : Config.get("journal.prio", 3)
    property int prioOnce: -1
    property string prioFor: ""
    function setPrio(p: int): void { prioOnce = -1; Config.set("journal.prio", p); }
    function showUnit(scope: string, unit: string): void {
        Config.set("journal.scope", scope);
        prioOnce = 6; prioFor = unit;
        source = unit; text = ""; range = "boot";
    }
    readonly property string scope: Config.get("journal.scope", "system")
    readonly property int limit: Config.get("journal.limit", 300)
    property string range: "boot"
    property string source: ""
    property string text: ""

    property var entries: []
    property var sources: []
    property bool loaded: false
    property string error: ""
    readonly property bool loading: reader.running

    function filter(): var { return { scope, prio, range, source, text, limit }; }
    function refresh(): void {
        if (reader.running) { again = true; return; }
        error = "";
        reader.command = Proc.run(J.argv(filter()));
        reader.running = true;
    }
    property bool again: false
    function follow(): void { Quickshell.execDetached(L.terminalArgv(Config.terminal(), J.followArgv(filter()))); }

    onPrioChanged: if (loaded) refresh()
    onScopeChanged: if (loaded) refresh()
    onRangeChanged: if (loaded) refresh()
    onSourceChanged: { if (source !== prioFor) prioOnce = -1; if (loaded) refresh(); }

    Process {
        id: reader
        stdout: StdioCollector { id: out }
        stderr: StdioCollector { id: err }
        onExited: code => {
            const e = J.parse(out.text);
            root.entries = e;
            if (!root.source && !root.text) root.sources = J.sources(e, 8);
            root.error = e.length ? "" : err.text.trim().split("\n").filter(l => l).pop() || "";
            root.loaded = true;
            if (root.again) { root.again = false; root.refresh(); }
        }
    }
}
