pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/sysinfo.js" as Sys
import "../lib/proc.js" as Proc

// Audio visualiser data from cava (raw ascii output). Runs only while used and media plays; 30
// frames a second (the bars ease between frames — 60 doubled the work for no visible gain).
Singleton {
    id: root

    property int users: 0
    property var values: []
    readonly property int bars: Math.max(8, Math.min(256, Config.get("desktop.visualiser.bars", 220)))
    readonly property bool active: users > 0 && Media.players.some(p => p.isPlaying) && !Niri.fullscreen
    readonly property string configPath: Paths.cacheDir + "/cava.conf"

    function acquire(): void { users++; }
    function release(): void { users = Math.max(0, users - 1); }

    onActiveChanged: if (!active) values = []
    property bool restarting: false
    onBarsChanged: { writeConfig(); restarting = true; restartTimer.restart(); }
    Component.onCompleted: Qt.callLater(writeConfig)

    Timer { id: restartTimer; interval: 300; onTriggered: root.restarting = false }
    function writeConfig(): void {
        conf.setText("[general]\nbars = " + bars + "\nframerate = 30\n[input]\nmethod = pipewire\n[output]\nmethod = raw\nraw_target = /dev/stdout\nchannels = stereo\ndata_format = ascii\nascii_max_range = 1000\nbar_delimiter = 59\n[smoothing]\nnoise_reduction = 60\n");
    }

    // setText fails if ~/.cache/sell doesn't exist yet; retry once it does.
    FileView { id: conf; path: root.configPath; printErrors: false; onSaveFailed: retryWrite.start() }
    Timer { id: retryWrite; interval: 1000; onTriggered: root.writeConfig() }

    Process {
        id: reader
        running: root.active && !root.restarting && !root.down
        command: Proc.guarded(["cava", "-p", root.configPath])
        onStarted: root.since = Date.now()
        stdout: SplitParser {
            onRead: line => { root.values = Sys.cava(line, 1000); root.fails = 0; }
        }
        // cava gone while still wanted (crashed, PipeWire restarted, killed): never leave the last
        // frame frozen on screen; try again after a pause (longer each time it fails at once)
        onExited: {
            root.values = [];
            if (root.active && !root.restarting) {
                root.down = true;
                const r = Proc.restartPlan({ fails: root.fails, since: root.since }, Date.now(), { base: 1000, cap: 30000 });
                root.fails = r.fails;
                relaunch.interval = r.delay;
                relaunch.restart();
            }
        }
    }
    property bool down: false
    property int fails: 0
    property real since: 0
    Timer { id: relaunch; onTriggered: root.down = false }
}
