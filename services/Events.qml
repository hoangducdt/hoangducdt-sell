pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/ics.js" as Ics
import "../lib/icsremote.js" as R
import "../lib/proc.js" as Proc

// Events from local calendars: the .ics files under `calendar.paths` (vdirsyncer / khal folders,
// GNOME's local calendar…). Read when a calendar view asks (ensure), at most once a minute. Remote
// calendars (6.24, calendar.remote: .ics URLs) are fetched every calendar.remoteHours hours into the
// cache (lib/icsremote.js), offline the last copy is used; their events carry the source colour. Reminders (N2, calendar.remindMinutes, 0 = off): a notification that many
// minutes before a timed event, with "Mở link họp" when it has a Meet / Zoom / Teams… link (lib/ics.js
// reminders / meetingLink). One Timer sleeps until the next reminder (the files read again at most hourly).
Singleton {
    id: root

    property var localEvents: []     // lib/ics.js parse() output of the local folders
    // every event: local + each remote source's (tagged with its colour)
    readonly property var events: {
        let all = localEvents;
        for (const s of remote ?? []) if (remoteParsed[s.key]) all = all.concat(R.tag(remoteParsed[s.key], s.color));
        return all;
    }
    readonly property int remindMinutes: Math.max(0, Math.min(120, Config.get("calendar.remindMinutes", 10)))
    property var fired: ({})     // reminderKey → true: each occurrence reminded once (kept in reminded.json)
    property double readAt: 0
    property string readText: ""   // what the last read gave (parsed into events)
    // (keyed by content: any Config.set re-evaluates the binding with a new array — the files were read
    // again on every setting change, audit 7)
    readonly property string dirsKey: JSON.stringify(Ics.expandDirs(Config.get("calendar.paths", []), Paths.home))
    readonly property var dirs: JSON.parse(dirsKey)
    onDirsKeyChanged: if (readAt > 0 || remindMinutes > 0) { readAt = 0; ensure(); }
    onRemindMinutesChanged: if (remindMinutes > 0) ensure(); else wake.stop()
    // (the first reminder waits for reminded.json: a restart must not remind again)
    property bool firedLoaded: false
    onFiredLoadedChanged: if (firedLoaded && remindMinutes > 0) { if (readAt > 0) remind(); else ensure(); }

    // remind what is due, then sleep until the next one (at most an hour: the files may have changed)
    function remind(): void {
        if (remindMinutes <= 0) { wake.stop(); return; }
        if (!firedLoaded) return;
        const now = Date.now();
        const r = Ics.reminders(between(now, now + 86400000), now, remindMinutes, fired);
        if (r.due.length) {
            const f = Object.assign({}, fired);
            for (const o of r.due) { f[Ics.reminderKey(o)] = true; notice.createObject(root, { occ: o }); }
            fired = f;
            firedStore.setText(Ics.firedSerialize(f, now));
        }
        wake.interval = Math.max(1000, Math.min(3600000, r.next ? r.next - now : 3600000));
        wake.restart();
    }
    FileView {
        id: firedStore
        path: Paths.stateDir + "/reminded.json"
        printErrors: false
        atomicWrites: true
        onLoaded: { root.fired = Ics.firedParse(text(), Date.now()); root.firedLoaded = true; }
        onLoadFailed: root.firedLoaded = true
    }
    Timer {
        id: wake
        onTriggered: { if (Date.now() - root.readAt >= 3600000) { root.readAt = 0; root.ensure(); } else root.remind(); }
    }
    Component {
        id: notice
        Process {
            id: np
            property var occ: ({})
            running: true
            command: Proc.run(["notify-send", "-a", Proc.APP, "-i", "event", "-u", "normal"]
                .concat(np.occ.link ? ["-A", "open=" + I18n.tr("Mở link họp")] : [])
                .concat(["--", np.occ.title || I18n.tr("Sự kiện"),
                         // (the location is the calendar's text: escaped, the body is rich text — audit 11 R2#5b)
                         Proc.escBody(I18n.tr("Bắt đầu lúc ") + Qt.formatTime(new Date(np.occ.start), "hh:mm") + (np.occ.location ? " · " + np.occ.location : ""))]))
            stdout: StdioCollector {
                onStreamFinished: { if (text.trim() === "open" && np.occ.link) Qt.openUrlExternally(np.occ.link); np.destroy(); }
            }
        }
    }

    function ensure(): void {
        if (reader.running || Date.now() - readAt < 60000) return;
        const list = dirsKey ? JSON.parse(dirsKey) : [];     // (not dirs: may not be there yet at start)
        syncIfDue();
        if (list.length === 0) { localEvents = []; readText = ""; return; }
        reader.command = Proc.run(Ics.readArgv(list));
        reader.running = true;
    }
    // events added from the calendar go to a calendar of our own, inside the default calendar folder
    readonly property string ownDir: Paths.dataHome + "/calendars/hoangducdt"
    property string error: ""
    // ev = { title, day: Date, from / to: minutes after midnight | null, location } (lib/ics.js newEvent)
    function add(ev: var): void {
        const uid = Date.now().toString(36) + "-" + Math.floor(Math.random() * 1e9).toString(36) + "-hoangducdt";
        const argv = Ics.writeArgv(ownDir, uid, Ics.newEvent(ev, uid, Date.now()));
        if (!argv || writer.running) return;
        // our calendar not among the folders read (removed in Settings)? read it from now on
        if (!dirs.some(d => ownDir === d || ownDir.indexOf(d + "/") === 0))
            Config.set("calendar.paths", Config.get("calendar.paths", []).concat([ownDir]));
        error = "";
        writer.command = argv;
        writer.running = true;
    }
    Process {
        id: writer
        stderr: StdioCollector { id: writeErr }
        onExited: code => {
            if (code !== 0) root.error = writeErr.text.trim() || I18n.tr("Không ghi được sự kiện");
            root.readAt = 0;
            root.ensure();
        }
    }

    // occurrences overlapping [from, to)
    function between(from: double, to: double): var {
        return events.length ? Ics.occurrences(events, from, to, 500) : [];
    }

    Process {
        id: reader
        stdout: StdioCollector {
            // (the same text as last time — read again every hour for the reminders: not parsed again,
            // a big calendar stalled the shell hourly — audit 8 R5#F4)
            onStreamFinished: {
                if (text !== root.readText) { root.readText = text; root.localEvents = Ics.parse(text); }
                root.readAt = Date.now(); root.remind();
            }
        }
    }

    // ── 6.24: remote calendars ──
    readonly property string remoteKey: JSON.stringify(R.sources(Config.get("calendar.remote", [])))
    readonly property var remote: JSON.parse(remoteKey)
    readonly property int remoteHours: R.hours(Config.get("calendar.remoteHours", 1))
    property var remoteParsed: ({})    // source key → parsed events (untagged: a new colour needs no fetch)
    property var remoteText: ({})      // source key → the copy last parsed
    property var remoteStatus: ({})    // source key → { at: ms of the last good fetch, ok: last try worked }
    property double syncedAt: 0
    property var queue: []
    readonly property bool syncing: fetcher.running || queue.length > 0
    // a source added: fetch (all — simple, a few small files)
    // (reads the key itself: it changes while the singleton is being built, before `remote` is there)
    onRemoteKeyChanged: if (JSON.parse(remoteKey).some(s => !remoteParsed[s.key])) { syncedAt = 0; sync(); }
    function syncIfDue(): void { if ((remote ?? []).length > 0 && R.due(syncedAt, Date.now(), remoteHours)) sync(); }
    function sync(): void {
        if (!remote || remote.length === 0 || syncing) return;
        syncedAt = Date.now();
        queue = remote.slice();
        next();
    }
    function next(): void {
        if (queue.length === 0) { remind(); return; }
        const s = queue[0];
        queue = queue.slice(1);
        const argv = R.fetchArgv(s.url, Paths.cacheDir + "/calendars/" + s.key + ".ics");
        if (!argv) { next(); return; }
        fetcher.src = s;
        fetcher.command = Proc.run(argv);
        fetcher.running = true;
    }
    Timer {
        interval: root.remoteHours * 3600000
        repeat: true
        running: (root.remote ?? []).length > 0 && root.syncedAt > 0
        onTriggered: root.sync()
    }
    Process {
        id: fetcher
        property var src: null
        stdout: StdioCollector {
            onStreamFinished: {
                const r = R.parseFetch(text), k = fetcher.src ? fetcher.src.key : "";
                if (k) {
                    const st = Object.assign({}, root.remoteStatus);
                    st[k] = { at: r.ok ? Date.now() : (st[k] ? st[k].at : 0), ok: r.ok };
                    root.remoteStatus = st;
                    // (unchanged since the last fetch: not parsed again — a big calendar stalls the UI thread)
                    if (r.body && r.body !== root.remoteText[k]) {
                        const tx = Object.assign({}, root.remoteText), p = Object.assign({}, root.remoteParsed);
                        tx[k] = r.body; p[k] = Ics.parse(r.body);
                        root.remoteText = tx; root.remoteParsed = p;
                    }
                }
                Qt.callLater(root.next);
            }
        }
    }
}
