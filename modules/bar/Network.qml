import QtQuick
import qs.theme
import qs.services
import qs.components

BarChip {
    icon: Network.icon()
    fallback: Network.kind === "ethernet" ? "󰈀" : Network.connected ? "󰖩" : "󰖪"
    text: Network.kind === "wifi" || Network.kind === "other" ? Network.ssid : Network.kind === "ethernet" ? I18n.tr("Mạng dây") : I18n.tr("Ngắt mạng")
    active: Network.connected
    onClicked: ShellState.openNetwork("wifi")
    HoverOpen { isOpen: ShellState.openPanel === "network" && ShellState.networkMode === "wifi"; onOpen: ShellState.openNetwork("wifi") }
}
