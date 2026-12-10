import QtQuick
import qs.theme
import qs.services
import qs.components

// While "keep the screen on" (Idle.caffeine) is on: a coffee chip, so it isn't forgotten; click turns it
// off. Sits with the REC / privacy chips (bar module "record").
BarChip {
    readonly property bool shown: Idle.caffeine
    visible: shown
    icon: "coffee"
    active: true
    color: Theme.colors.m3secondary
    onClicked: Idle.caffeine = false
}
