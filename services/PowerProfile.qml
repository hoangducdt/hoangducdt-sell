pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Services.UPower as UP
import "../lib/powerprofile.js" as M

Singleton {
    id: root

    readonly property var order: M.modes(UP.PowerProfiles.hasPerformanceProfile)
    readonly property var names: ({ [UP.PowerProfile.PowerSaver]: "power-saver", [UP.PowerProfile.Balanced]: "balanced", [UP.PowerProfile.Performance]: "performance" })
    property bool available: false
    readonly property string current: available ? (names[UP.PowerProfiles.profile] ?? "") : ""

    function icon(p: string): string {
        return p === "performance" ? "bolt" : p === "power-saver" ? "eco" : "balance";
    }
    function label(p: string): string {
        return p === "performance" ? I18n.tr("Hiệu năng") : p === "power-saver" ? I18n.tr("Tiết kiệm") : I18n.tr("Cân bằng");
    }
    function set(p: string): void {
        const v = p === "performance" ? UP.PowerProfile.Performance : p === "power-saver" ? UP.PowerProfile.PowerSaver : UP.PowerProfile.Balanced;
        if (v === UP.PowerProfile.Performance && !UP.PowerProfiles.hasPerformanceProfile) return;
        UP.PowerProfiles.profile = v;
    }
    function cycle(): void {
        set(M.next(order, current));
    }

    Process {
        running: true
        command: ["busctl", "--system", "status", "net.hadess.PowerProfiles"]
        stdout: StdioCollector {}
        onExited: code => root.available = code === 0
    }
}
