pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/autorotate.js" as Ar
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property bool available: false
    property string orientation: ""
    property bool turned: false
    readonly property bool locked: Config.get("display.rotationLock", false)

    function apply(): void {
        const argv = Ar.plan(orientation, Quickshell.screens.map(s => s.name), locked, !turned);
        if (argv) Quickshell.execDetached(argv);
    }
    function toggleLock(): void { Config.set("display.rotationLock", !locked); }
    onLockedChanged: if (!locked) apply()
    onOrientationChanged: apply()

    Process {
        id: hw
        running: true
        command: ["sh", "-c", "cat /sys/class/dmi/id/chassis_type 2>/dev/null; echo @@; cat /proc/bus/input/devices 2>/dev/null; :"]
        stdout: StdioCollector {
            onStreamFinished: {
                const i = text.indexOf("@@");
                if (Ar.rotatable(text.slice(0, i), text.slice(i + 2))) has.running = true;
            }
        }
    }
    Process {
        id: has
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
                if (!r.orientation) return;
                if (root.orientation !== "" && r.orientation !== root.orientation) root.turned = true;
                root.orientation = r.orientation;
            }
        }
    }
}
