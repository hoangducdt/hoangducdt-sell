pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.components
import "../lib/usage.js" as U
import "../lib/proc.js" as Proc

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
    onAppChanged: { tick(Date.now()); now = Date.now(); hold(); }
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

    // ── 6.70: per-day limits (usage.limits { app_id: minutes }; needs usage.enabled). The focused app over
    // its limit is `blocked` (modules/breaks/LimitOverlay.qml covers its screen); 5 minutes before, a
    // notification. "+5 min" and "not today" last until midnight, in memory (a restart forgets them). ──
    readonly property var limits: U.cleanLimits(Config.get("usage.limits", {}))
    property double now: Date.now()
    property string today: U.dayKey(Date.now())
    property var extra: ({})        // today's extra minutes { app: minutes }
    property var skipped: ({})      // apps let go for today { app: true }
    property var warned: ({})       // apps already warned today
    readonly property var limit: U.limitCheck(limits, app, U.usedToday(data, now, app, { app: current, since }), { extra, skipped })
    // held while the cover has the keyboard (niri then has no focused window: app is ""), with the window to close
    property string blocked: ""
    property var blockedWindow: null
    function hold(): void {
        const b = U.holdStep(blocked, { app, over: limit.state === "over" });
        if (b && b !== blocked) blockedWindow = Niri.focusedWindow?.id ?? null;
        blocked = b;
    }
    Timer {
        interval: 10000; repeat: true
        running: root.enabled && root.loaded && root.app !== "" && (root.limits[root.app] ?? 0) > 0
        onTriggered: root.now = Date.now()
    }
    onNowChanged: {
        const d = U.dayKey(now);
        if (d !== today) { today = d; extra = {}; skipped = {}; warned = {}; }
    }
    onLimitChanged: {
        hold();
        if (limit.state !== "warn" || warned[app]) return;
        warned = Object.assign({}, warned, { [app]: true });
        Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Sắp hết giờ dùng hôm nay"),
            I18n.tr("%1: còn %2 phút").arg(Apps.lookup(app)?.name ?? app).arg(Math.max(1, Math.ceil(limit.left / 60))), { icon: "appointment-soon" }));
    }
    function grant(a: string, mins: int): void {
        if (!a) return;
        extra = Object.assign({}, extra, { [a]: (extra[a] ?? 0) + mins });
        now = Date.now();
        release();
    }
    function skipToday(a: string): void { if (a) skipped = Object.assign({}, skipped, { [a]: true }); release(); }
    // close the blocked window (by id: the cover has the focus, niri's focused window is none)
    function closeBlocked(): void {
        if (blockedWindow !== null) Niri.action("close-window", "--id", String(blockedWindow));
        release();
    }
    // the cover goes; focus returns to the window, and hold() blocks again if it is still over
    function release(): void { blocked = ""; blockedWindow = null; }

    FileView {
        path: root.enabled ? root.file : ""
        printErrors: false
        onLoaded: { root.data = U.prune(U.parse(text()), Date.now(), root.keepDays); root.loaded = true; }
        onLoadFailed: { root.data = {}; root.loaded = true; }
    }
    Process {
        id: writer
        property string input: ""
        command: Proc.atomicWriteArgv(root.file)
        stdinEnabled: true
        onStarted: { write(input); input = ""; stdinEnabled = false; }
        onExited: stdinEnabled = true
    }
}
