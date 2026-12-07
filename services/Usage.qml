pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.components
import "../lib/usage.js" as U

// App usage time, opt-in (usage.enabled, off by default). Counts the focused window's app id
// (never its title) while the user is there: not while locked or idle 5 min (media inhibitors keep
// it counting). Totals stay in memory and are written at most every 5 minutes, 0600, to
// <state>/usage.json, kept usage.keepDays days. Nothing runs while it is off; nothing is sent.
Singleton {
    id: root

    readonly property bool enabled: Config.get("usage.enabled", false)
    readonly property int keepDays: Config.get("usage.keepDays", 30)
    readonly property string file: Paths.stateDir + "/usage.json"
    property var data: ({})
    property bool loaded: false
    property bool dirty: false

    readonly property string app: enabled && loaded && !ShellState.locked && !away.isIdle ? (Niri.focusedWindow?.app_id ?? "") : ""
    property string current: ""
    property double since: 0

    // close the running span at `end` and start one for the app focused now
    function tick(end: double): void {
        if (current && since && end > since) {
            data = U.add(data, current, since, end, 3600);
            dirty = true;
        }
        current = app;
        since = Date.now();
    }
    onAppChanged: tick(Date.now())
    onEnabledChanged: if (!enabled) flush()

    IdleWatch {
        id: away
        enabled: root.enabled
        timeout: 300
        respectInhibitors: true
        // (the 5 idle minutes were not use)
        onIsIdleChanged: if (isIdle) root.tick(Date.now() - 300000)
    }
    Timer { interval: 300000; repeat: true; running: root.enabled && root.loaded; onTriggered: { root.tick(Date.now()); root.flush(); } }

    function flush(): void {
        if (!dirty || !loaded || writer.running) return;
        data = U.prune(data, Date.now(), keepDays);
        writer.input = JSON.stringify(data);
        dirty = false;
        writer.running = true;
    }
    // forget everything (the file too)
    function clear(): void {
        data = {};
        dirty = false;
        since = Date.now();
        Quickshell.execDetached(["rm", "-f", "--", file]);
    }
    function top(days: int, n: int): var {
        return U.top(data, Date.now(), days, n);
    }

    FileView {
        path: root.enabled ? root.file : ""
        printErrors: false
        onLoaded: { root.data = U.prune(U.parse(text()), Date.now(), root.keepDays); root.loaded = true; }
        onLoadFailed: { root.data = {}; root.loaded = true; }
    }
    Process {
        id: writer
        property string input: ""
        command: U.writeArgv(root.file)
        stdinEnabled: true
        onStarted: { write(input); input = ""; stdinEnabled = false; }
        onExited: stdinEnabled = true
    }
}
