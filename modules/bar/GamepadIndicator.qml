import QtQuick
import qs.theme
import qs.services
import qs.config
import qs.components

BarChip {
    id: chip
    readonly property bool shown: Gamepads.chip.shown && Config.get("gamepad.chip", true)
    visible: shown
    icon: "sports_esports"
    active: true
    color: Gamepads.chip.low ? Theme.colors.m3error : Theme.colors.m3secondary
    text: Gamepads.chip.text
    onClicked: GameHud.deskOpen = true
    HoverHandler { id: hover }
    BarInfo { target: chip; hovered: hover.hovered; text: Gamepads.chip.tip }
}
