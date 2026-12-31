pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Services.Notifications
import qs.config
import "../lib/notifs.js" as Nf

Singleton {
    id: root

    readonly property bool dnd: Config.get("notifications.dnd", false)
    signal shown(var snap)
    readonly property int maxHistory: Config.get("notifications.history", 100)
    readonly property int defaultTimeout: Config.get("notifications.timeout", 5000)
    readonly property var timeouts: ({ low: Config.get("notifications.timeoutLow", 3000), normal: defaultTimeout,
                                       critical: Config.get("notifications.timeoutCritical", 0), respectApp: Config.get("notifications.respectApp", true) })
    function timeoutFor(n: var): int { return Nf.toastTimeout(n.urgency === NotificationUrgency.Critical ? 2 : n.urgency === NotificationUrgency.Low ? 0 : 1, n.expireTimeout, timeouts); }
    function dismissToasts(): void { for (const t of toasts.slice()) t.dismiss(); toasts = []; }
    readonly property var muted: Config.get("notifications.muted", [])
    readonly property var quietCfg: Config.get("notifications.quiet", ({ enabled: false, from: "22:00", to: "07:00" }))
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
    readonly property string reasonKey: Nf.autoReasons({ recording: Recorder.recording, sharing: (Privacy.usage?.screen ?? []).map(c => c.id), mirror: ScreenMirror.running, fullscreen: Niri.fullscreen, quiet: root.quiet },
                                                       { dndWhileRecording: Config.get("notifications.dndWhileRecording", true), dndFullscreen: Config.get("notifications.dndFullscreen", false) }).join(" ")
    readonly property var reasons: reasonKey ? reasonKey.split(" ") : []
    property var skips: []
    onReasonKeyChanged: {
        skips = Nf.keepSkips(skips, reasonKey.split(" "));
        console.info("[sell] quiet by itself:", reasonKey || "no");
    }
    function showAnyway(): void { skips = reasons.slice(); }
    readonly property var quietReasons: Nf.withoutSkipped(reasons, skips)
    readonly property bool autoDnd: quietReasons.length > 0
    readonly property var quietTexts: Nf.reasonTexts(quietReasons, (Privacy.usage?.viewers ?? []).map(a => Apps.lookup(a)?.name ?? a))
        .map(r => I18n.tr(r.text).replace("%1", () => r.arg))
    readonly property string quietWhy: quietTexts.join(" · ")
    function state(): var { return { silenced, dnd, dndBy: Config.get("notifications.dndBy", ""), dndSince, dndUntil, reasons, shownAnyway: skips, why: dnd ? "" : quietWhy }; }
    readonly property bool silenced: dnd || autoDnd
    readonly property var apps: Nf.knownApps(history, muted)
    function isMuted(app: string): bool { return Nf.isMuted(app, muted); }
    function toggleMuted(app: string): void { Config.set("notifications.muted", Nf.toggleMuted(muted, app)); }
    readonly property var rules: Config.get("notifications.rules", [])
    function activeRules(list: var): var { return Nf.cleanRules(list, Date.now()); }
    function addRule(input: var): bool { const r = Nf.addRule(rules, input, Date.now()); if (!r) return false; Config.set("notifications.rules", r); return true; }
    function removeRule(rule: var): void { Config.set("notifications.rules", Nf.removeRule(rules, rule, Date.now())); }
    function appMuteRule(app: string, list: var): int { return Nf.muteRuleFor(list, app, Date.now()); }
    function toggleMuteFor(app: string, minutes: int): void { const r = Nf.toggleMuteFor(rules, app, minutes, Date.now()); if (r) Config.set("notifications.rules", r); }
    function minutesLeft(rule: var): int { return Nf.minutesLeft(rule, Date.now()); }
    property var toasts: []
    property var history: []

    function entryOf(desktopEntry: string): var {
        const id = Nf.entryId(desktopEntry);
        return id ? (DesktopEntries.byId(id) ?? DesktopEntries.heuristicLookup(id)) : null;
    }
    function nameOf(appName: string, desktopEntry: string): string {
        return Nf.displayName(appName, desktopEntry, entryOf(desktopEntry)?.name ?? "");
    }
    function iconOf(image: string, appIcon: string, desktopEntry: string): string {
        const c = Nf.iconCandidates(image, appIcon, entryOf(desktopEntry)?.icon ?? "");
        if (c.image) return c.image;
        for (const n of c.names) { const p = Icons.path(n, true); if (p) return p; }
        return "";
    }

    readonly property string dndFrom: Nf.dndWay(Config.get("notifications.dndBy", ""))
    readonly property real dndSince: Config.get("notifications.dndSince", 0)
    property bool ownDnd: false
    property bool ready: false
    readonly property Timer settle: Timer { running: true; interval: 3000; onTriggered: root.ready = true }
    function setDnd(on: bool, way: string): void {
        ownDnd = true;
        if (on) { Config.set("notifications.dndBy", way); Config.set("notifications.dndSince", Date.now()); }
        console.info("[sell] do not disturb:", on ? "on" : "off", way);
        Config.set("notifications.dnd", on);
        ownDnd = false;
    }
    function toggleDnd(way: string): void {
        Config.set("notifications.dndUntil", 0);
        setDnd(!dnd, way);
    }
    onDndChanged: {
        if (!dnd && dndUntil > 0) Qt.callLater(() => Config.set("notifications.dndUntil", 0));
        if (dnd && !ownDnd && ready) Qt.callLater(() => { Config.set("notifications.dndBy", ""); Config.set("notifications.dndSince", Date.now()); });
    }
    readonly property real dndUntil: Config.get("notifications.dndUntil", 0)
    property string dndChoice: ""
    property real clock: Date.now()
    readonly property int dndLeft: dnd && dndUntil > clock ? Math.ceil((dndUntil - clock) / 60000) : 0
    function setDndFor(choice: var, way: string): void {
        const until = Nf.dndUntil(choice, Date.now(), quietCfg.to);
        dndChoice = String(choice);
        clock = Date.now();
        Config.set("notifications.dndUntil", until);
        setDnd(true, way);
    }
    Timer {
        running: root.dnd && root.dndUntil > 0
        interval: 30000; repeat: true; triggeredOnStart: true
        onTriggered: {
            root.clock = Date.now();
            if (root.clock >= root.dndUntil) { Config.set("notifications.dndUntil", 0); root.setDnd(false, "timer"); }
        }
    }
    readonly property int maxToasts: Config.get("notifications.maxToasts", 5)

    function removeToast(n: var): void {
        toasts = toasts.filter(t => t !== n);
    }
    function expireToast(n: var): void {
        removeToast(n);
        n.expire();
    }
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
        inlineReplySupported: true
        bodyMarkupSupported: true
        bodyHyperlinksSupported: true
        imageSupported: true
        persistenceSupported: true

        onNotification: n => {
            n.tracked = true;
            const snap = {
                id: n.id, appName: root.nameOf(n.appName, n.desktopEntry), appIcon: n.appIcon, image: n.image, desktopEntry: n.desktopEntry,
                summary: n.summary, body: n.body, urgency: n.urgency, time: Date.now(), progress: Nf.progress(n.hints),
                device: Nf.phoneDevice(n.appName, n.desktopEntry, n.hints)
            };
            const verdict = Nf.decide({ app: snap.appName, summary: snap.summary, body: snap.body,
                                        urgency: n.urgency === NotificationUrgency.Critical ? 2 : n.urgency === NotificationUrgency.Low ? 0 : 1 },
                                      root.rules, Date.now(), { dnd: root.dnd, muted: root.muted, autoDnd: root.autoDnd });
            if (verdict === "drop") { n.expire(); return; }
            root.history = [snap].concat(root.history).slice(0, root.maxHistory);
            const follow = () => Qt.callLater(root.refreshSnap, n);
            n.hintsChanged.connect(follow);
            n.summaryChanged.connect(follow);
            n.bodyChanged.connect(follow);
            n.closed.connect(() => root.removeToast(n));
            if (verdict === "show") {
                root.toasts = root.toasts.concat([n]);
                root.shown(snap);
                if (Config.get("notifications.sound", true) && (n.urgency !== NotificationUrgency.Low || Config.get("notifications.soundLow", false)))
                    Sounds.play("notification");
                while (root.toasts.length > root.maxToasts) {
                    const victim = root.toasts.find(t => t.urgency !== NotificationUrgency.Critical) ?? root.toasts[0];
                    root.expireToast(victim);
                }
            } else {
                n.expire();
            }
        }
    }
}
