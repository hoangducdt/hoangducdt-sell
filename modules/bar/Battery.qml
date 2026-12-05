import QtQuick
import qs.theme
import qs.services
import qs.components

// Laptop battery: level (and a bolt while charging); hidden on a machine without one.
// Click: the power menu's neighbour — the system panel.
BarChip {
    readonly property bool shown: Battery.present

    visible: shown
    icon: Battery.icon
    fallback: "󰁹"
    text: Math.round(Battery.level * 100) + "%"
    active: Battery.charging || Battery.level > 0.15
    onClicked: ShellState.toggle("syspanel", "")
}
