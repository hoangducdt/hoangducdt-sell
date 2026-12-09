import QtQuick
import qs.theme
import qs.services
import qs.components

// While focus mode (5.54) is on: a chip, so it isn't forgotten; click ends it. Sits with the REC /
// privacy / caffeine chips (bar module "record").
BarChip {
    readonly property bool shown: Focus.active
    visible: shown
    icon: "center_focus_strong"
    active: true
    color: Theme.colors.m3tertiary
    onClicked: Focus.stop()
}
