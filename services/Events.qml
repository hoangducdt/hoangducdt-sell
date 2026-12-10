pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/ics.js" as Ics
import "../lib/proc.js" as Proc

// Events from local calendars: the .ics files under `calendar.paths` (vdirsyncer / khal folders,
// GNOME's local calendar…). Read when a calendar view asks (ensure), at most once a minute; no
// timer, no watcher, nothing fetched over the network.
Singleton {
    id: root

    property var events: []      // lib/ics.js parse() output
    property double readAt: 0
    readonly property var dirs: Ics.expandDirs(Config.get("calendar.paths", []), Paths.home)
    onDirsChanged: if (readAt > 0) { readAt = 0; ensure(); }

    function ensure(): void {
        if (reader.running || Date.now() - readAt < 60000) return;
        if (dirs.length === 0) { events = []; return; }
        reader.command = Proc.run(Ics.readArgv(dirs));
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
            onStreamFinished: { root.events = Ics.parse(text); root.readAt = Date.now(); }
        }
    }
}
