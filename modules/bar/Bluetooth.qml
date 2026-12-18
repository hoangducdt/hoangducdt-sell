import QtQuick
import Quickshell.Bluetooth
import qs.theme
import qs.services
import qs.components

// Left click: devices popup · right click: power
BarChip {
    readonly property var adapter: Bluetooth.defaultAdapter
    readonly property var connectedDevs: Bluetooth.devices.values.filter(d => d.connected)
    readonly property bool shown: !!adapter

    visible: shown
    icon: !adapter?.enabled ? "bluetooth_disabled" : connectedDevs.length > 0 ? "bluetooth_connected" : "bluetooth"
    fallback: !adapter?.enabled ? "󰂲" : "󰂯"
    text: !adapter?.enabled ? I18n.tr("Tắt") : connectedDevs.length > 0 ? connectedDevs[0].name : I18n.tr("Bật")
    active: !!adapter?.enabled   // on = lit, like the network chip (only with a device connected before: on and idle looked off); a device shows in the icon and name
    onClicked: m => {
        if (m.button === Qt.RightButton && adapter) {
            Sounds.play(adapter.enabled ? "powerOff" : "powerOn");
            adapter.enabled = !adapter.enabled;
        } else {
            ShellState.openNetwork("bluetooth");
        }
    }
    HoverOpen { isOpen: ShellState.openPanel === "network" && ShellState.networkMode === "bluetooth"; onOpen: ShellState.openNetwork("bluetooth") }
}
