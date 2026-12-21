import QtQuick
import qs.theme
import qs.services
import qs.components

BarChip {
    readonly property bool shown: Battery.present

    visible: shown
    icon: Battery.icon
    fallback: "󰁹"
    text: Math.round(Battery.level * 100) + "%"
    active: Battery.charging || Battery.level > 0.15
    onClicked: ShellState.toggle("syspanel", "")
}
