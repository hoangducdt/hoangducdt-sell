import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

IconButton {
    icon: "settings"
    fallback: ""
    type: "tonal"
    padding: 3
    iconSize: Theme.barFor(QsWindow.window?.screen?.name ?? "").iconSize
    onClicked: ShellState.settingsOpen = !ShellState.settingsOpen
}
