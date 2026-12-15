pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/ics.js" as Ics
import "../lib/proc.js" as Proc

// Events from local calendars: the .ics files under `calendar.paths` (vdirsyncer / khal folders,
// GNOME's local calendar…). Read when a calendar view asks (ensure), at most once a minute; nothing
// fetched over the network. Reminders (N2, calendar.remindMinutes, 0 = off): a notification that many
// minutes before a timed event, with "Mở link họp" when it has a Meet / Zoom / Teams… link (lib/ics.js
// reminders / meetingLink). One Timer sleeps until the next reminder (the files read again at most hourly).
Singleton {
    id: root

    property var events: []      // lib/ics.js parse() output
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
                         I18n.tr("Bắt đầu lúc ") + Qt.formatTime(new Date(np.occ.start), "hh:mm") + (np.occ.location ? " · " + np.occ.location : "")]))
            stdout: StdioCollector {
                onStreamFinished: { if (text.trim() === "open" && np.occ.link) Qt.openUrlExternally(np.occ.link); np.destroy(); }
            }
        }
    }

    function ensure(): void {
        if (reader.running || Date.now() - readAt < 60000) return;
        const list = dirsKey ? JSON.parse(dirsKey) : [];     // (not dirs: may not be there yet at start)
        if (list.length === 0) { events = []; readText = ""; return; }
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
                if (text !== root.readText) { root.readText = text; root.events = Ics.parse(text); }
                root.readAt = Date.now(); root.remind();
            }
        }
    }
}
