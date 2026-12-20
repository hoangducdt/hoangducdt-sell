pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Notifications
import qs.config
import "../lib/notifs.js" as Nf

// Notification daemon. `toasts` are live popups, `history` keeps plain snapshots.
// DND hides popups (except critical) but still records history.
Singleton {
    id: root

    readonly property bool dnd: Config.get("notifications.dnd", false)
    signal shown(var snap)   // 6.132.2: a notification shown as a toast (not dropped, muted or held back by DND)
    readonly property int maxHistory: Config.get("notifications.history", 100)
    readonly property int defaultTimeout: Config.get("notifications.timeout", 5000)
    readonly property var timeouts: ({ low: Config.get("notifications.timeoutLow", 3000), normal: defaultTimeout,
                                       critical: Config.get("notifications.timeoutCritical", 0), respectApp: Config.get("notifications.respectApp", true) })
    function timeoutFor(n: var): int { return Nf.toastTimeout(n.urgency === NotificationUrgency.Critical ? 2 : n.urgency === NotificationUrgency.Low ? 0 : 1, n.expireTimeout, timeouts); }
    function dismissToasts(): void { for (const t of toasts.slice()) t.dismiss(); toasts = []; }
    readonly property var muted: Config.get("notifications.muted", [])
    // Do not disturb by itself: recording / sharing the screen (default on), fullscreen (default off)
    // quiet hours (5.46): DND by itself between two times of day — one timer to the next start / end
    // (at most an hour ahead, so a suspend that slept past it is caught up soon)
    readonly property var quietCfg: Config.get("notifications.quiet", ({ enabled: false, from: "22:00", to: "07:00" }))
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string quietCfgKey: JSON.stringify(quietCfg)
    property bool quiet: false
    function updateQuiet(): void {
        const on = !!quietCfg.enabled, now = new Date();
        quiet = on && Nf.quietNow(now, quietCfg.from, quietCfg.to);
        const ms = on ? Nf.quietNextMs(now, quietCfg.from, quietCfg.to) : 0;
        quietTimer.stop();
        if (ms > 0) { quietTimer.interval = Math.min(ms + 1000, 3600000); quietTimer.start(); }
    }
    onQuietCfgKeyChanged: updateQuiet()
    Component.onCompleted: updateQuiet()
    Timer { id: quietTimer; onTriggered: root.updateQuiet() }
    readonly property bool autoDnd: Nf.autoDnd({ recording: Recorder.recording || (Privacy.usage?.screen?.length ?? 0) > 0, fullscreen: Niri.fullscreen, quiet: root.quiet },
                                               { dndWhileRecording: Config.get("notifications.dndWhileRecording", true), dndFullscreen: Config.get("notifications.dndFullscreen", false) }) ?? false
    // notifications held back now, by hand or by itself (the bar's control centre button shows it)
    readonly property bool silenced: dnd || autoDnd
    readonly property var apps: Nf.knownApps(history, muted)
    function isMuted(app: string): bool { return Nf.isMuted(app, muted); }
    function toggleMuted(app: string): void { Config.set("notifications.muted", Nf.toggleMuted(muted, app)); }
    // rules (lib/notifs.js): saved back cleaned (expired ones go); the newest first
    readonly property var rules: Config.get("notifications.rules", [])
    function activeRules(list: var): var { return Nf.cleanRules(list, Date.now()); }
    function addRule(input: var): bool { const r = Nf.addRule(rules, input, Date.now()); if (!r) return false; Config.set("notifications.rules", r); return true; }
    function removeRule(rule: var): void { Config.set("notifications.rules", Nf.removeRule(rules, rule, Date.now())); }
    // history: the app muted for a while (lib/notifs.js toggleMuteFor) — -1 when not
    function appMuteRule(app: string, list: var): int { return Nf.muteRuleFor(list, app, Date.now()); }
    function toggleMuteFor(app: string, minutes: int): void { const r = Nf.toggleMuteFor(rules, app, minutes, Date.now()); if (r) Config.set("notifications.rules", r); }
    function minutesLeft(rule: var): int { return Nf.minutesLeft(rule, Date.now()); }
    property var toasts: []
    property var history: []

    // app_name "" (portal, some Electron/Qt apps): the desktop entry's name and icon (lib/notifs.js)
    function entryOf(desktopEntry: string): var {
        const id = Nf.entryId(desktopEntry);
        return id ? (DesktopEntries.byId(id) ?? DesktopEntries.heuristicLookup(id)) : null;
    }
    function nameOf(appName: string, desktopEntry: string): string {
        return Nf.displayName(appName, desktopEntry, entryOf(desktopEntry)?.name ?? "");
    }
    // what to draw: a real image, else the first theme icon that exists ("" = the bell)
    function iconOf(image: string, appIcon: string, desktopEntry: string): string {
        const c = Nf.iconCandidates(image, appIcon, entryOf(desktopEntry)?.icon ?? "");
        if (c.image) return c.image;
        for (const n of c.names) { const p = Icons.path(n, true); if (p) return p; }
        return "";
    }

    function toggleDnd(): void {
        Config.set("notifications.dndUntil", 0);   // by hand: no limit (either way)
        Config.set("notifications.dnd", !dnd);
    }
    // turned off by anything (game / focus mode leaving, IPC): an old limit must not end a later DND
    // (deferred: dnd comes from Config — a set inside its change was a binding loop, audit 11 R1#4)
    onDndChanged: if (!dnd && dndUntil > 0) Qt.callLater(() => Config.set("notifications.dndUntil", 0))
    // 6.7 DND for a while: minutes, or "morning" (quiet hours' end, else 07:00) — lib/notifs.js dndUntil
    readonly property real dndUntil: Config.get("notifications.dndUntil", 0)
    property string dndChoice: ""       // the last preset picked (the tile's side button steps from it)
    property real clock: Date.now()     // ticks each 30 s only while a limit runs
    readonly property int dndLeft: dnd && dndUntil > clock ? Math.ceil((dndUntil - clock) / 60000) : 0
    function setDndFor(choice: var): void {
        const until = Nf.dndUntil(choice, Date.now(), quietCfg.to);
        dndChoice = String(choice);
        clock = Date.now();
        Config.set("notifications.dndUntil", until);
        Config.set("notifications.dnd", true);
    }
    Timer {
        running: root.dnd && root.dndUntil > 0
        interval: 30000; repeat: true; triggeredOnStart: true
        onTriggered: {
            root.clock = Date.now();
            if (root.clock >= root.dndUntil) { Config.set("notifications.dndUntil", 0); Config.set("notifications.dnd", false); }
        }
    }
    readonly property int maxToasts: Config.get("notifications.maxToasts", 5)

    function removeToast(n: var): void {
        toasts = toasts.filter(t => t !== n);
    }
    // Toast timed out: release the notification (history keeps a snapshot).
    function expireToast(n: var): void {
        removeToast(n);
        n.expire();
    }
    // Keyboard (5.82): Enter on a history row / the newest popup. A notification still alive runs its
    // default action; one gone (only a snapshot left) focuses a window of its app, when there is one.
    function live(id: int): var { return server.trackedNotifications.values.find(n => n.id === id) ?? null; }
    function activate(id: int): void {
        const n = live(id);
        const def = n?.actions.find(a => a.identifier === "default");
        if (def) { def.invoke(); n.dismiss(); return; }
        const h = history.find(x => x.id === id);
        const app = String(h?.desktopEntry || h?.appName || "").toLowerCase();
        const w = app ? Niri.windows.find(x => String(x.app_id ?? "").toLowerCase() === app || String(x.app_id ?? "").toLowerCase().endsWith("." + app)) : null;
        if (w) Niri.focusWindow(w.id);
    }
    // 6.67: the Nth action button of a notification still showing (1-based; lib/notifs.js actionAt)
    function invokeAction(id: int, n: var): bool {
        const a = Nf.actionAt(live(id)?.actions, n);
        if (a) a.invoke();
        return !!a;
    }
    function copyCode(id: int): bool {
        const h = history.find(x => x.id === id);
        const code = h ? Nf.otpCode(h.summary, h.body) : "";
        if (code) Clipboard.copySecret(code);
        return code !== "";
    }
    // the newest popup (IPC notifs activateLatest | dismissLatest | copyCode — bind them to keys in niri)
    readonly property var latestToast: toasts.length ? toasts[toasts.length - 1] : null
    function activateLatest(): void { if (latestToast) activate(latestToast.id); }
    function dismissLatest(): void { if (latestToast) latestToast.dismiss(); }
    function actionLatest(n: var): bool { return latestToast ? invokeAction(latestToast.id, n) : false; }
    function copyLatestCode(): void {
        const n = latestToast ?? (history.length ? history[0] : null);
        if (n) copyCode(n.id);
    }
    function refreshSnap(n: var): void {
        if (!n) return;
        const i = history.findIndex(h => h.id === n.id);
        if (i < 0) return;
        const h = Object.assign({}, history[i], { summary: n.summary, body: n.body, progress: Nf.progress(n.hints) });
        history = history.slice(0, i).concat([h], history.slice(i + 1));
    }
    // 6.107: the lock screen's notifications widget: these gone from the history and from the screen
    function dismissIds(ids: var): void {
        for (const id of ids || []) live(id)?.dismiss();
        history = history.filter(h => (ids || []).indexOf(h.id) < 0);
    }
    function removeHistory(id: int): void {
        history = history.filter(h => h.id !== id);
    }
    function clear(): void {
        history = [];
        for (const n of server.trackedNotifications.values.slice())
            n.dismiss();
        toasts = [];
    }

    NotificationServer {
        id: server

        keepOnReload: false
        actionsSupported: true
        inlineReplySupported: true   // a reply field on the popup when the app offers one (5.58)
        bodyMarkupSupported: true
        bodyHyperlinksSupported: true
        imageSupported: true
        persistenceSupported: true

        onNotification: n => {
            n.tracked = true;
            const snap = {
                id: n.id, appName: root.nameOf(n.appName, n.desktopEntry), appIcon: n.appIcon, image: n.image, desktopEntry: n.desktopEntry,
                summary: n.summary, body: n.body, urgency: n.urgency, time: Date.now(), progress: Nf.progress(n.hints),
                device: Nf.phoneDevice(n.appName, n.desktopEntry, n.hints)   // 6.90: mirrored from this phone
            };
            // rules (notifications.rules), muted apps, Do not disturb (by hand or automatic): lib/notifs.js decide
            const verdict = Nf.decide({ app: snap.appName, summary: snap.summary, body: snap.body,
                                        urgency: n.urgency === NotificationUrgency.Critical ? 2 : n.urgency === NotificationUrgency.Low ? 0 : 1 },
                                      root.rules, Date.now(), { dnd: root.dnd, muted: root.muted, autoDnd: root.autoDnd });
            if (verdict === "drop") { n.expire(); return; }
            root.history = [snap].concat(root.history).slice(0, root.maxHistory);
            // 6.36: an app updating the same notification (a progress, a new text): its history row follows
            // (Quickshell sends no new notification for a replace — only the properties change)
            const follow = () => Qt.callLater(root.refreshSnap, n);
            n.hintsChanged.connect(follow);
            n.summaryChanged.connect(follow);
            n.bodyChanged.connect(follow);
            n.closed.connect(() => root.removeToast(n));
            if (verdict === "show") {
                root.toasts = root.toasts.concat([n]);
                root.shown(snap);
                // sound: off entirely, or skipped for low-urgency notifications
                if (Config.get("notifications.sound", true) && (n.urgency !== NotificationUrgency.Low || Config.get("notifications.soundLow", false)))
                    Sounds.play("notification");
                while (root.toasts.length > root.maxToasts) {
                    const victim = root.toasts.find(t => t.urgency !== NotificationUrgency.Critical) ?? root.toasts[0];
                    root.expireToast(victim);
                }
            } else {
                n.expire(); // DND / muted app / mute rule: recorded in history only
            }
        }
    }
}
