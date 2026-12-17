pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/updates.js" as U
import "../lib/period.js" as P
import "../lib/maintenance.js" as Mt
import "../lib/launcher.js" as L
import "../lib/proc.js" as Proc

// Package updates waiting (lib/updates.js): checked 3 min after start, then every
// updates.intervalHours (6), and when the system panel opens if the last check is > 30 min old.
// One short process per check; nothing runs in between. Upgrading opens a terminal (upgrade) or runs
// inside the shell (Software.upgradeSystem, 6.33.1). With updates.news
// the same check reads the Arch news feed and the last full upgrade's time (5.81).
Singleton {
    id: root

    readonly property bool enabled: Config.get("updates.check", true)
    readonly property real intervalMs: P.periodMs(Config.get("updates.intervalHours", 6), 3600e3, 6, 1, 168)
    readonly property bool newsOn: Config.get("updates.news", true)
    property var result: ({ ok: false, helper: "", repo: [], aur: [], count: 0, review: false, news: [] })
    readonly property int count: result.ok ? result.count : 0
    // Arch news since the last full upgrade (5.81): read before upgrading — some need a manual step
    readonly property var news: enabled && newsOn ? (result.news ?? []) : []
    function openNews(item: var): void { Quickshell.execDetached(["xdg-open", item?.link || U.NEWS_URL]); }
    property real lastCheck: 0
    readonly property bool checking: proc.running
    readonly property bool failed: lastCheck > 0 && !result.ok

    // turned on again: the news fetched now (the last check ran without them — they stayed empty up to
    // the next check, hours later: audit 8 R4#L5)
    onNewsOnChanged: if (newsOn && enabled && !(result.news ?? []).length) { lastCheck = 0; check(false); }
    function check(forced: bool): void {
        if (!enabled || proc.running || upgrader.running) return;
        if (U.due(lastCheck, Date.now(), intervalMs, forced)) { proc.withNews = root.newsOn; proc.running = true; }
    }
    function upgrade(closeText: string): void {
        if (upgrader.running) return;
        upgrader.command = Mt.inTerminal(Config.terminal(), closeText, U.waitLock(U.upgradeArgv(result.helper, result.review),
            I18n.tr("Đang chờ pacman khác chạy xong (có thể Quickshell đang được build lại ở nền)…")), L.terminalArgv);
        upgrader.running = true;
    }

    Process {
        id: proc
        // the news asked for when this run started: turned on during it, one more run fetches them
        // (audit 9 R4-12)
        property bool withNews: false
        command: Proc.guarded(["sh", "-c", U.CHECK + (withNews ? U.NEWS : "")])
        stdout: StdioCollector { onStreamFinished: {
            root.result = U.parse(text); root.lastCheck = Date.now();
            if (root.newsOn && !proc.withNews) { root.lastCheck = 0; Qt.callLater(root.check, false); }
        } }
    }
    // the terminal running the upgrade: when it closes, check again
    Process {
        id: upgrader
        onExited: { root.lastCheck = 0; root.check(false); }
    }
    Timer {
        running: root.enabled
        interval: root.lastCheck ? root.intervalMs : 180000
        repeat: true
        onTriggered: root.check(false)
    }
}
