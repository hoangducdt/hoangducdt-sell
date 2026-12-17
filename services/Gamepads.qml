pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower
import qs.config
import "../lib/gamepad.js" as G
import "../lib/battery.js" as B
import "../lib/proc.js" as Proc

// 6.119.1: the gamepads plugged in (docs/6.119.1-gamepad-battery.md) — /proc/bus/input/devices read at
// start and again when udev reports an input device added / removed (no polling), each with its battery
// (UPower's gaming-input devices) when it has one; a notification when one drops to 15 % / 5 %.
Singleton {
    id: root

    property var devices: []      // lib/gamepad.js parseDevices
    readonly property var batteries: UPower.devices.values
        .filter(d => d.ready && d.type === UPowerDeviceType.GamingInput)
        .map(d => ({ model: d.model, level: B.level(d.percentage),
                     charging: d.state === UPowerDeviceState.Charging || d.state === UPowerDeviceState.FullyCharged || d.state === UPowerDeviceState.PendingCharge }))
    readonly property var pads: devices.map(p => Object.assign({}, p, { battery: G.batteryOf(p, devices, batteries) }))
    readonly property var chip: G.chip(pads, s => I18n.tr(s))

    function reread(): void { reader.running = true; }
    Component.onCompleted: reread()
    Process {
        id: reader
        command: ["sh", "-c", "cat /proc/bus/input/devices"]
        stdout: StdioCollector { onStreamFinished: root.devices = G.parseDevices(text) }
    }
    // input devices come and go: read again (debounced — one plug gives several events)
    Process {
        id: monitor
        running: true
        command: Proc.guarded(["sh", "-c", "exec udevadm monitor --udev --subsystem-match=input"])   // (ends with the shell: audit 10 R1#5)
        stdout: SplitParser { onRead: line => { if (/\b(add|remove)\b/.test(line)) settle.restart(); } }
        onExited: retry.restart()
    }
    Timer { id: settle; interval: 700; onTriggered: root.reread() }
    Timer { id: retry; interval: 30000; onTriggered: monitor.running = true }

    // ── 6.119.2: button combos → shell actions (docs/6.119.2-gamepad-bindings.md) ──
    readonly property var bindings: G.cleanBindings(Config.get("gamepad.bindings", []))
    property bool recording: false
    property var rec: ({ max: [], done: false })
    signal recorded(var buttons)
    function startRecording(): void { rec = { max: [], done: false }; recording = true; }
    function stopRecording(): void { recording = false; }
    function setBindings(list: var): void { Config.set("gamepad.bindings", G.cleanBindings(list)); }
    function run(action: string): void {
        switch (action) {
        case "desk": GameHud.deskOpen = !GameHud.deskOpen; break;
        case "hud": GameHud.toggle(); break;
        case "screenshot": Screenshot.screen(); break;
        case "launcher": ShellState.openPanel === "launcher" ? ShellState.close() : ShellState.openLauncher(""); break;
        case "mic": Audio.toggleMicMute(); break;
        case "record": Recorder.toggle("screen"); break;
        case "couch": Couch.toggle(); break;   // 6.151
        }
    }
    // a pad's buttons changed (held: sorted numbers)
    function handleHeld(prev: var, held: var): void {
        if (recording) {
            rec = G.recordStep(rec, held);
            if (rec.done) { recording = false; recorded(rec.max); }
            return;
        }
        for (const b of G.fired(prev, held, bindings)) run(b.action);
    }
    // one reader per pad, only while a combo is set, one is being recorded or couch mode is open (stdbuf: od would hold the
    // events back until 4 KiB of them)
    readonly property bool listening: devices.length > 0 && (bindings.length > 0 || recording || Couch.open)
    Instantiator {
        model: root.listening ? root.devices : []
        delegate: Process {
            id: rd
            required property var modelData
            property var held: []
            readonly property var map: G.jsMap(G.bits(modelData.key), G.bits(modelData.abs), modelData.vendor)   // (6.151: couch mode reads controls by name)
            running: true
            command: Proc.guarded(["sh", "-c", 'exec stdbuf -oL od -An -v -tu1 -w8 "$1"', "sh", "/dev/input/" + modelData.js])
            stdout: SplitParser {
                onRead: line => {
                    const ev = G.parseEvent(line);
                    if (ev && Couch.open) Couch.input(ev, rd.map);
                    if (!ev || ev.kind !== "button") return;
                    const next = G.press(rd.held, ev);
                    if (next.join() === rd.held.join()) return;
                    const prev = rd.held;
                    rd.held = next;
                    if (!ev.init) root.handleHeld(prev, next);
                }
            }
        }
    }

    // low battery, once per crossing, not while charging (lib/battery.js warn, as the laptop's)
    signal batteryLow()
    property var lastLevel: ({})
    onPadsChanged: {
        const next = {};
        for (const p of pads) {
            if (!p.battery) continue;
            const k = p.uniq || p.name;
            const prev = lastLevel[k] ?? -1, cur = p.battery.level;
            next[k] = cur;
            const w = B.warn(prev, cur, p.battery.charging);
            if (w) batteryLow();   // (6.152: the RGB lights flash)
            if (w) Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Pin tay cầm yếu (%1%)").arg(Math.round(cur * 100)), p.name,
                { urgency: w === "critical" ? "critical" : "normal", icon: "input-gaming" }));
        }
        lastLevel = next;
    }
}
