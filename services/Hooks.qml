pragma Singleton
import QtQuick
import Quickshell
import qs.config
import "../lib/hooks.js" as H
import qs.components

Singleton {
    id: root

    readonly property var hooks: Config.get("hooks", ({}))
    property bool ready: false

    function fire(event: string, vars: var): void {
        const p = H.plan(root.hooks, event, vars);
        if (p) Quickshell.execDetached(p);
    }

    Timer { running: true; interval: 5000; onTriggered: { root.ready = true; root.fire("startup", {}); } }

    readonly property var idleList: H.idleList(root.hooks.idle)
    Instantiator {
        model: root.idleList
        delegate: IdleWatch {
            id: iw
            required property var modelData
            enabled: root.ready && !Idle.keptOn
            timeout: modelData.minutes * 60
            respectInhibitors: true
            onIsIdleChanged: {
                const p = H.idlePlan(iw.modelData, isIdle);
                if (p && enabled) Quickshell.execDetached(p);
            }
        }
    }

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
