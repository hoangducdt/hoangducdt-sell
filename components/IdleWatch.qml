import QtQuick
import Quickshell
import Quickshell.Wayland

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
