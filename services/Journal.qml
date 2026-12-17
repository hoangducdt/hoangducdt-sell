pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/journal.js" as J
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

// 6.98: what the dashboard's "Nhật ký" tab shows (lib/journal.js): the systemd journal's newest entries
// for a level and worse, a scope (system / user, kept in journal.*), a time range, a service and a text.
// Read when the tab is shown or a filter changes, nothing in the background.
Singleton {
    id: root

    readonly property int prio: prioOnce >= 0 ? prioOnce : Config.get("journal.prio", 3)
    // 6.121: a level for one look (a failed unit's log down to info), not saved; picking a level or
    // another source ends it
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
    property var sources: []          // the most frequent services of the last unfiltered read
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
            // 1: nothing matched (a -g search), or no journal access; a message on stderr says which
            root.error = e.length ? "" : err.text.trim().split("\n").filter(l => l).pop() || "";
            root.loaded = true;
            if (root.again) { root.again = false; root.refresh(); }
        }
    }
}
