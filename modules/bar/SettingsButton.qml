import QtQuick
import qs.theme
import qs.services
import qs.components

// Opens the Settings window (Mod+,).
IconButton {
    icon: "settings"
    fallback: ""
    type: "tonal"
    padding: 3
    iconSize: Theme.bar.iconSize
    onClicked: ShellState.settingsOpen = !ShellState.settingsOpen
}
