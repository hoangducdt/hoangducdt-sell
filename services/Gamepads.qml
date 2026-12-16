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
        command: ["sh", "-c", "exec udevadm monitor --udev --subsystem-match=input"]
        stdout: SplitParser { onRead: line => { if (/\b(add|remove)\b/.test(line)) settle.restart(); } }
        onExited: retry.restart()
    }
    Timer { id: settle; interval: 700; onTriggered: root.reread() }
    Timer { id: retry; interval: 30000; onTriggered: monitor.running = true }

    // low battery, once per crossing, not while charging (lib/battery.js warn, as the laptop's)
    property var lastLevel: ({})
    onPadsChanged: {
        const next = {};
        for (const p of pads) {
            if (!p.battery) continue;
            const k = p.uniq || p.name;
            const prev = lastLevel[k] ?? -1, cur = p.battery.level;
            next[k] = cur;
            const w = B.warn(prev, cur, p.battery.charging);
            if (w) Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Pin tay cầm yếu (%1%)").arg(Math.round(cur * 100)), p.name,
                { urgency: w === "critical" ? "critical" : "normal", icon: "input-gaming" }));
        }
        lastLevel = next;
    }
}
