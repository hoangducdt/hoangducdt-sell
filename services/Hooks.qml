pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/hooks.js" as H

// 6.56: the user's commands on shell events (config hooks.<event>, lib/hooks.js): run detached
// through sh with SELL_EVENT + SELL_* data. Values the shell reads at start (wallpaper, power,
// Wi-Fi) are not events: changes count only once `ready` (a few seconds after start).
Singleton {
    id: root

    readonly property var hooks: Config.get("hooks", ({}))
    property bool ready: false

    function fire(event: string, vars: var): void {
        const p = H.plan(root.hooks, event, vars);
        if (p) Quickshell.execDetached(p);
    }

    Timer { running: true; interval: 5000; onTriggered: { root.ready = true; root.fire("startup", {}); } }

    Connections {
        target: Wallpaper
        function onCurrentChanged(): void { if (root.ready && Wallpaper.current) root.fire("wallpaper", { path: Wallpaper.current }); }
    }
    Connections {
        target: ShellState
        function onLockedChanged(): void { if (root.ready) root.fire(ShellState.locked ? "lock" : "unlock", {}); }
    }
    Connections {
        target: Battery
        function onOnBatteryChanged(): void { if (root.ready) root.fire("power", { source: Battery.onBattery ? "battery" : "ac" }); }
        function onWarned(kind: string, percent: int): void { root.fire("battery", { level: percent, state: kind }); }
    }
    // Wi-Fi: the SSID settles first (a roam / reconnect passes through "" for a moment)
    property string lastSsid: ""
    Connections {
        target: Network
        function onSsidChanged(): void { if (root.ready) wifiSettle.restart(); else root.lastSsid = Network.ssid; }
    }
    Timer {
        id: wifiSettle
        interval: 2000
        onTriggered: if (Network.ssid !== root.lastSsid) { root.lastSsid = Network.ssid; root.fire("wifi", { ssid: Network.ssid }); }
    }
}
