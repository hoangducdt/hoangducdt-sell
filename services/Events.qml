pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/ics.js" as Ics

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
        reader.command = Ics.readArgv(dirs);
        reader.running = true;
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
