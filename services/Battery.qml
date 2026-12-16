pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower
import "../lib/battery.js" as B
import "../lib/proc.js" as Proc

// The laptop battery (UPower's display device): level, charging, time left, and the low (15 %) /
// critical (5 %) warnings — once per crossing, never while charging. Nothing on a desktop.
Singleton {
    id: root

    readonly property var dev: UPower.displayDevice
    readonly property bool present: !!dev && dev.ready && dev.isLaptopBattery && dev.isPresent
    readonly property real level: present ? B.level(dev.percentage) : 0
    readonly property bool charging: present && (dev.state === UPowerDeviceState.Charging || dev.state === UPowerDeviceState.FullyCharged || dev.state === UPowerDeviceState.PendingCharge)
    readonly property bool onBattery: UPower.onBattery
    readonly property string icon: B.icon(level, charging)
    readonly property string timeLeft: !present ? "" : charging ? B.eta(dev.timeToFull) : B.eta(dev.timeToEmpty)

    signal warned(string kind, int percent)   // "low" | "critical", on crossing (lib/battery.js warn)
    property real lastLevel: -1
    onLevelChanged: {
        if (!present) return;
        const w = B.warn(lastLevel, level, charging);
        lastLevel = level;
        if (!w) return;
        root.warned(w, Math.round(level * 100));   // 6.56 hooks
        // (detached: a second warning while the first notify-send still runs is never dropped — R1#16)
        Quickshell.execDetached(Proc.notifyArgv(
            w === "critical" ? I18n.tr("Pin sắp hết (%1%)").arg(Math.round(level * 100)) : I18n.tr("Pin yếu (%1%)").arg(Math.round(level * 100)),
            w === "critical" ? I18n.tr("Cắm sạc ngay — máy sẽ tự tắt khi hết pin.") : I18n.tr("Nên cắm sạc."),
            { urgency: w === "critical" ? "critical" : "normal", icon: "battery-caution" }));
    }

    // Charge limit (5.48, lib/battery.js): UPower's EnableChargeThreshold — read when Settings shows it
    readonly property string upPath: B.upowerPath(UPower.devices.values.find(d => d.isLaptopBattery && d.isPresent)?.nativePath ?? "")
    property var charge: null            // { supported, enabled, start, end } or null (no battery / older UPower)
    property string chargeError: ""
    function readCharge(): void {
        if (!upPath || chargeRead.running) return;
        chargeRead.command = Proc.run(B.chargeReadArgv(upPath));   // (busctl missing: still ends)
        chargeRead.running = true;
    }
    function setChargeLimit(on: bool): void {
        if (!upPath || chargeSet.running) return;
        chargeError = "";
        chargeSet.command = Proc.run(B.chargeSetArgv(upPath, on));
        chargeSet.running = true;
    }
    Process {
        id: chargeRead
        stdout: StdioCollector { onStreamFinished: root.charge = B.parseCharge(text) }
    }
    Process {
        id: chargeSet
        stderr: StdioCollector { onStreamFinished: root.chargeError = text.trim().split("\n")[0] ?? "" }
        onExited: root.readCharge()
    }

    // Peripherals with a battery (mouse, keyboard, headset…: UPower devices) — system panel row, and
    // the same low / critical warnings once per crossing. Event-driven (UPower D-Bus), no polling.
    readonly property var peripherals: B.peripherals(UPower.devices.values.filter(d => d.ready && !d.isLaptopBattery).map(d => ({
        key: d.nativePath, kind: UPowerDeviceType.toString(d.type), name: d.model, percentage: d.percentage
    })))
    property var peripheralLevels: ({})
    onPeripheralsChanged: {
        const r = B.peripheralWarn(peripheralLevels, peripherals);
        peripheralLevels = r.next;
        const w = r.warn[0];
        if (!w) return;
        Quickshell.execDetached(Proc.notifyArgv(I18n.tr("Pin %1 yếu (%2%)").replace("%1", w.name).replace("%2", Math.round(w.level * 100)), I18n.tr("Nên sạc thiết bị này."), { urgency: w.kind === "critical" ? "critical" : "normal", icon: "battery-caution" }));
    }
}
