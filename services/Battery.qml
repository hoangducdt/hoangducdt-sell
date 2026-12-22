pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower
import "../lib/battery.js" as B
import "../lib/proc.js" as Proc

Singleton {
    id: root

    readonly property var dev: UPower.displayDevice
    readonly property bool present: !!dev && dev.ready && dev.isLaptopBattery && dev.isPresent
    readonly property real level: present ? B.level(dev.percentage) : 0
    readonly property bool charging: present && (dev.state === UPowerDeviceState.Charging || dev.state === UPowerDeviceState.FullyCharged || dev.state === UPowerDeviceState.PendingCharge)
    readonly property bool onBattery: UPower.onBattery
    readonly property string icon: B.icon(level, charging)
    readonly property string timeLeft: !present ? "" : charging ? B.eta(dev.timeToFull) : B.eta(dev.timeToEmpty)

    readonly property var packs: B.packs(UPower.devices.values.filter(d => d.ready && d.isLaptopBattery && d.isPresent).map(d => ({
        name: d.nativePath, healthSupported: d.healthSupported, health: d.healthPercentage
    })))
    readonly property string packNames: packs.map(p => p.name).join(" ")
    property var cycles: ({})
    readonly property string healthText: packs.map(p => B.packLine(p, cycles, packs.length > 1, s => I18n.tr(s))).filter(l => l).join("\n")
    onPackNamesChanged: readCycles()
    function readCycles(): void {
        if (!packNames || cycleRead.running) return;
        cycleRead.command = Proc.run(B.cyclesArgv(packNames.split(" ")));
        cycleRead.running = true;
    }
    Process {
        id: cycleRead
        stdout: StdioCollector { onStreamFinished: root.cycles = B.parseCycles(text) }
    }

    signal warned(string kind, int percent)
    property real lastLevel: -1
    onLevelChanged: {
        if (!present) return;
        const w = B.warn(lastLevel, level, charging);
        lastLevel = level;
        if (!w) return;
        root.warned(w, Math.round(level * 100));
        Quickshell.execDetached(Proc.notifyArgv(
            w === "critical" ? I18n.tr("Pin sắp hết (%1%)").arg(Math.round(level * 100)) : I18n.tr("Pin yếu (%1%)").arg(Math.round(level * 100)),
            w === "critical" ? I18n.tr("Cắm sạc ngay — máy sẽ tự tắt khi hết pin.") : I18n.tr("Nên cắm sạc."),
            { urgency: w === "critical" ? "critical" : "normal", icon: "battery-caution" }));
    }

    readonly property string upPath: B.upowerPath(UPower.devices.values.find(d => d.isLaptopBattery && d.isPresent)?.nativePath ?? "")
    property var charge: null
    property string chargeError: ""
    function readCharge(): void {
        if (!upPath || chargeRead.running) return;
        chargeRead.command = Proc.run(B.chargeReadArgv(upPath));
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
