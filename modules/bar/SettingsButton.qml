import QtQuick
import Quickshell
import qs.theme
import qs.services
import qs.components

// Opens the Settings window (Mod+,).
IconButton {
    icon: "settings"
    fallback: ""
    type: "tonal"
    padding: 3
    iconSize: Theme.barFor(QsWindow.window?.screen?.name ?? "").iconSize   // this bar's screen
    onClicked: ShellState.settingsOpen = !ShellState.settingsOpen
}
