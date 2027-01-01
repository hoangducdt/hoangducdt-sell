pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import qs.components
import "../lib/locks.js" as L

Singleton {
    id: root

    property bool caps: false
    property bool num: false
    property bool scroll: false
    property int barUsers: 0
    property bool ready: false
    property var track: ({})
    signal toggled(string key, bool on)

    readonly property bool wanted: Config.get("osd.locks", true) || ShellState.locked || barUsers > 0
    property var paths: []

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
    IdleWatch {
        id: inputIdle
        enabled: poll.running
        timeout: L.INPUT_IDLE_S
        respectInhibitors: false
    }
    Timer {
        id: poll
        interval: L.pollInterval(inputIdle.isIdle, L.unsettled(root.track))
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
                if (!t && !finder.running) finder.running = true;
                vals.push({ key: f.modelData.key, text: t });
            }
            root.track = L.settle(root.track, L.state(vals, root.track.seen), Date.now());
            const s = root.track.shown;
            if (!s) return;
            if (root.ready && s.caps !== root.caps) root.toggled("caps", s.caps);
            if (root.ready && s.num !== root.num) root.toggled("num", s.num);
            root.caps = s.caps;
            root.num = s.num;
            root.scroll = s.scroll;
            root.ready = true;
        }
    }
    onWantedChanged: if (!wanted) { ready = false; track = {}; }
}
