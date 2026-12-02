import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

// Opens the control centre (system panel: brightness, quick toggles, notifications).
IconButton {
    icon: "tune"
    fallback: ""
    type: ShellState.openPanel === "syspanel" && ["main", "notifs"].includes(ShellState.syspanelPage) ? "filled" : "tonal"
    padding: 3
    iconSize: Theme.barFor(QsWindow.window?.screen?.name ?? "").iconSize   // this bar's screen
    onClicked: ShellState.openSyspanel("main")
    HoverOpen { isOpen: ShellState.openPanel === "syspanel" && ShellState.syspanelPage === "main"; onOpen: ShellState.openSyspanel("main") }
}
