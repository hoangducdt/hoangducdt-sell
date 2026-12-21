import QtQuick
import qs.theme
import qs.services
import qs.components

BarChip {
    readonly property bool shown: Focus.active
    visible: shown
    icon: "center_focus_strong"
    active: true
    color: Theme.colors.m3tertiary
    onClicked: Focus.stop()
}
