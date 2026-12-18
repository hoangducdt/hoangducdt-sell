pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.components
import "../lib/locks.js" as L

// Caps Lock / Num Lock / Scroll Lock from the keyboard LEDs (/sys/class/leds/*::capslock: one file per key is
// read — the kernel lights every keyboard's LEDs together).
// The LED files are found once (and again when a keyboard comes or goes), then read in-process —
// no shell loop, no fork per tick. Read only while someone needs it: the OSD's lock-key popup is
// on, the lock screen (its Caps Lock hint) is up, or a bar shows the lock-keys chip (barUsers).
Singleton {
    id: root

    property bool caps: false
    property bool num: false
    property bool scroll: false       // (no OSD for it: only the bar chip shows it)
    property int barUsers: 0          // lock-keys chips on the bars (modules/bar/LockKeys.qml)
    property bool ready: false        // first reading done (don't OSD the startup state)
    signal toggled(string key, bool on)

    readonly property bool wanted: Config.get("osd.locks", true) || ShellState.locked || barUsers > 0
    property var paths: []            // the LED brightness files: [{ key: "caps"|"num"|"scroll", path }]

    // the LED files, listed once (a glob, no loop) — again when one stops reading (a keyboard
    // unplugged) and every 10 minutes while wanted (one plugged in): a fork a minute was most of
    // this service's cost (audit 4 R5#P2)
    Process {
        id: finder
        running: root.wanted
        command: ["sh", "-c", "for f in /sys/class/leds/*::capslock/brightness /sys/class/leds/*::numlock/brightness /sys/class/leds/*::scrolllock/brightness; do [ -e \"$f\" ] && echo \"$f\"; done"]
        stdout: StdioCollector { onStreamFinished: root.paths = L.onePerKey(L.ledPaths(text)) }
    }
    Timer {
        interval: 600000
        repeat: true
        running: root.wanted
        onTriggered: finder.running = true
    }

    Instantiator {
        id: leds
        model: root.paths
        delegate: FileView {
            required property var modelData
            path: modelData.path
            blockLoading: true
            printErrors: false
        }
    }
    // no input for a few seconds: read slowly (lib/locks.js pollInterval)
    IdleWatch {
        id: inputIdle
        enabled: poll.running
        timeout: L.INPUT_IDLE_S
        respectInhibitors: false
    }
    Timer {
        id: poll
        interval: L.pollInterval(inputIdle.isIdle)
        repeat: true
        running: root.wanted && root.paths.length > 0 && !Idle.screensOff
        triggeredOnStart: true
        onTriggered: {
            const vals = [];
            for (let i = 0; i < leds.count; i++) {
                const f = leds.objectAt(i);
                if (!f) continue;
                f.reload();
                const t = f.text();
                if (!t && !finder.running) finder.running = true;   // (gone: list them again)
                vals.push({ key: f.modelData.key, text: t });
            }
            const s = L.state(vals);
            if (root.ready && s.caps !== root.caps) root.toggled("caps", s.caps);
            if (root.ready && s.num !== root.num) root.toggled("num", s.num);
            root.caps = s.caps;
            root.num = s.num;
            root.scroll = s.scroll;
            root.ready = true;
        }
    }
    onWantedChanged: if (!wanted) ready = false   // back on: the first reading is not a toggle
}
