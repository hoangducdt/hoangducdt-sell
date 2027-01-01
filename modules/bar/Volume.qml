import QtQuick
import qs.theme
import qs.services
import qs.components

BarChip {
    readonly property bool shown: Audio.ready

    visible: shown
    icon: Audio.icon()
    fallback: Audio.muted ? "󰝟" : "󰕾"
    text: Audio.label
    active: !Audio.muted
    buttons: Qt.LeftButton | Qt.RightButton
    onClicked: m => m.button === Qt.RightButton ? Audio.toggleMute() : ShellState.openNetwork("audio")

    WheelStepper {
        onStep: d => Audio.wheel(d > 0 ? 1 : -1)
    }
    HoverOpen { isOpen: ShellState.openPanel === "network" && ShellState.networkMode === "audio"; onOpen: ShellState.openNetwork("audio") }
}
