import QtQuick
import qs.theme
import qs.services
import qs.components

// Opens the control centre (system panel: brightness, quick toggles, notifications).
IconButton {
    icon: "tune"
    fallback: ""
    type: ShellState.openPanel === "syspanel" && ["main", "notifs"].includes(ShellState.syspanelPage) ? "filled" : "tonal"
    padding: 3
    iconSize: Theme.bar.iconSize
    onClicked: ShellState.openSyspanel("main")
    HoverOpen { isOpen: ShellState.openPanel === "syspanel" && ShellState.syspanelPage === "main"; onOpen: ShellState.openSyspanel("main") }
}
