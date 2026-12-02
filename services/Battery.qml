pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower
import "../lib/battery.js" as B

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

    property real lastLevel: -1
    onLevelChanged: {
        if (!present) return;
        const w = B.warn(lastLevel, level, charging);
        lastLevel = level;
        if (!w) return;
        notifier.command = ["notify-send", "-a", "sell", "-u", w === "critical" ? "critical" : "normal", "-i", "battery-caution",
            w === "critical" ? I18n.tr("Pin sắp hết (%1%)").arg(Math.round(level * 100)) : I18n.tr("Pin yếu (%1%)").arg(Math.round(level * 100)),
            w === "critical" ? I18n.tr("Cắm sạc ngay — máy sẽ tự tắt khi hết pin.") : I18n.tr("Nên cắm sạc.")];
        notifier.running = true;
    }
    Process { id: notifier }
}
