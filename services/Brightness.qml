pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/ddc.js" as Ddc

// Screen brightness: external monitors via DDC/CI (ddcutil), a laptop panel via its backlight
// (/sys/class/backlight, written with brightnessctl — no root needed). One worker per display;
// slider changes are debounced and coalesced so writes never pile up.
Singleton {
    id: root

    property bool available: false
    property var ddc: []                // [{ output, bus, model }]
    property var panels: []             // laptop backlights: [{ output, bus: -1, model, backlight }]
    readonly property var displays: panels.concat(ddc)
    property var values: ({})           // output → percent (0..100)
    property var pending: ({})          // output → percent waiting to be written
    property var busy: ({})             // output → bool
    signal changed(string output)   // only for key/IPC steps (drives the OSD)

    function get(output: string): real {
        return values[output] ?? -1;
    }
    function set(output: string, pct: real, silent: bool): void {
        pct = Math.round(Math.max(1, Math.min(100, pct)));
        const v = Object.assign({}, values);
        v[output] = pct;
        values = v;
        pending[output] = pct;
        if (!silent) changed(output);
        // Throttle: write right away if this display is idle, else coalesce until it is.
        if (!flush.running) flush.start();
    }
    function step(output: string, delta: real): void {
        if (get(output) >= 0) set(output, get(output) + delta, false);
    }
    function stepKey(delta: real): void {
        if (!available) { Quickshell.execDetached(["brightnessctl", "set", (delta > 0 ? delta + "%+" : (-delta) + "%-")]); return; }
        const out = Niri.focusedOutput ?? "";
        const mine = displays.filter(d => d.output === out);
        for (const d of (mine.length ? mine : displays)) step(d.output, delta);
    }
    function setAll(pct: real): void {
        for (const d of displays) set(d.output, pct, false);
    }

    Timer {
        id: flush
        interval: 60
        onTriggered: {
            for (const d of root.displays) {
                if (root.pending[d.output] === undefined || root.busy[d.output]) continue;
                const pct = root.pending[d.output];
                delete root.pending[d.output];
                root.busy[d.output] = true;
                writer.createObject(root, { output: d.output, command: d.backlight
                    ? ["brightnessctl", "-q", "-d", d.backlight, "set", pct + "%"]
                    : ["ddcutil", "setvcp", "10", String(pct), "--bus", String(d.bus), "--noverify"] });
            }
        }
    }

    Component {
        id: writer
        Process {
            property string output
            running: true
            onExited: {
                root.busy[output] = false;
                if (root.pending[output] !== undefined) flush.restart();
                destroy();
            }
        }
    }

    Component {
        id: reader
        Process {
            id: rp
            property string output
            running: true
            stdout: StdioCollector {
                onStreamFinished: {
                    const r = Ddc.parseVcp(text);
                    if (r) {
                        const v = Object.assign({}, root.values);
                        v[rp.output] = Math.round(r.value * 100 / Math.max(1, r.max));
                        root.values = v;
                    }
                }
            }
            onExited: destroy()
        }
    }

    Process {
        running: true
        command: ["ddcutil", "detect", "--brief"]
        stdout: StdioCollector {
            onStreamFinished: {
                root.ddc = Ddc.parseDetect(text);
                root.available = root.displays.length > 0;
                for (const d of root.ddc)
                    reader.createObject(root, { output: d.output, command: ["ddcutil", "getvcp", "10", "--bus", String(d.bus), "--brief"] });
            }
        }
    }

    // laptop panels: their backlight and the internal output niri reports
    Process {
        running: true
        command: ["sh", "-c", 'for d in /sys/class/backlight/*; do [ -r "$d/brightness" ] && echo "${d##*/} $(cat "$d/max_brightness") $(cat "$d/brightness")"; done; echo "@@"; niri msg --json outputs 2>/dev/null']
        stdout: StdioCollector {
            onStreamFinished: {
                const at = text.indexOf("@@");
                root.panels = Ddc.backlights(text.slice(0, Math.max(0, at)), text.slice(at + 2));
                root.available = root.displays.length > 0;
                const v = Object.assign({}, root.values);
                for (const p of root.panels) v[p.output] = p.value;
                root.values = v;
            }
        }
    }
}
