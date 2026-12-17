import QtQuick
import qs.theme
import qs.services
import qs.config
import qs.components

// 6.119.1: a gamepad plugged in — its icon and the lowest battery (red when low); the tooltip lists each
// pad. Click: the game desk (6.115). Off in Settings → Game HUD → Gamepads. Sits with the REC / privacy
// chips (bar module "record").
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
    Tooltip { target: chip; hovered: hover.hovered; text: Gamepads.chip.tip }
}
