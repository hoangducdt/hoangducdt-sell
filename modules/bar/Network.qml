import QtQuick
import qs.config
import qs.theme
import qs.services
import qs.components

BarChip {
    id: chip
    icon: Network.icon()
    fallback: Network.kind === "ethernet" ? "󰈀" : Network.connected ? "󰖩" : "󰖪"
    text: Network.kind === "wifi" || Network.kind === "other" ? Network.ssid : Network.kind === "ethernet" ? I18n.tr("Mạng dây") : I18n.tr("Ngắt mạng")
    active: Network.connected
    onClicked: ShellState.openNetwork("wifi")
    HoverOpen { isOpen: ShellState.openPanel === "network" && ShellState.networkMode === "wifi"; onOpen: ShellState.openNetwork("wifi") }
    // 6.18: details on hover — only when hovering does not open the panel (bar.hoverOpen off)
    HoverHandler { id: hover; enabled: !Config.get("bar.hoverOpen", true); onHoveredChanged: if (hovered) Network.loadDetails() }
    BarInfo {
        target: chip
        hovered: hover.hovered && Network.connected
        title: chip.text
        rows: Network.detailLines.map(l => ({ label: l[0], value: l[1] }))
    }
}
