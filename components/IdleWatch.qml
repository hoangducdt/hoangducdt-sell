import QtQuick
import Quickshell
import Quickshell.Wayland

// An idle monitor that follows its timeout: Quickshell 0.3.2's IdleMonitor keeps the timeout it was
// created with (Config loads after it, so idle.* settings were ignored until a restart) — a new
// one is made whenever the timeout changes. `isIdle` / `onIsIdleChanged` as on IdleMonitor.
Scope {
    id: root
    property bool enabled: true
    property real timeout: 60
    property bool respectInhibitors: true
    readonly property bool isIdle: enabled && (mon.object?.isIdle ?? false)

    Instantiator {
        id: mon
        model: root.enabled ? [root.timeout] : []
        delegate: IdleMonitor {
            required property real modelData
            timeout: modelData
            respectInhibitors: root.respectInhibitors
        }
    }
}
