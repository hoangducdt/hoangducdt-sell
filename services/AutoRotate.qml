pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/autorotate.js" as Ar
import "../lib/proc.js" as Proc

// 6.52.2: auto-rotation of the built-in panel from the accelerometer (iio-sensor-proxy's monitor-sensor)
// and the rotation lock. available: an accelerometer was found. monitor-sensor stops when there is none.
Singleton {
    id: root

    property bool available: false
    property string orientation: ""
    readonly property bool locked: Config.get("display.rotationLock", false)

    function apply(): void {
        const argv = Ar.plan(orientation, Quickshell.screens.map(s => s.name), locked);
        if (argv) Quickshell.execDetached(argv);
    }
    function toggleLock(): void { Config.set("display.rotationLock", !locked); }
    onLockedChanged: if (!locked) apply()          // unlocking catches up with how the device is held
    onOrientationChanged: apply()

    Process {
        id: has
        running: true
        command: Proc.haveArgv(["monitor-sensor"])
        stdout: StdioCollector { onStreamFinished: if (Proc.present(text)["monitor-sensor"]) sensor.running = true }
    }
    Process {
        id: sensor
        command: Proc.guarded(["monitor-sensor", "--accel"])
        stdout: SplitParser {
            onRead: line => {
                const r = Ar.parseLine(line);
                if (!r) return;
                if (r.sensor === false) { root.available = false; sensor.running = false; return; }
                if (r.sensor) root.available = true;
                if (r.orientation) root.orientation = r.orientation;
            }
        }
    }
}
