import QtQuick
import qs.theme
import qs.services
import qs.components

// Click: system panel · right click: mute · scroll: volume
BarChip {
    readonly property bool shown: Audio.ready

    visible: shown
    icon: Audio.icon()
    fallback: Audio.muted ? "󰝟" : "󰕾"
    text: Audio.muted ? "Mute" : Math.round(Audio.volume * 100) + "%"
    active: !Audio.muted
    onClicked: m => m.button === Qt.RightButton ? Audio.toggleMute() : ShellState.openNetwork("audio")

    WheelStepper {
        onStep: d => d > 0 ? Audio.up() : Audio.down()
    }
    HoverOpen { isOpen: ShellState.openPanel === "network" && ShellState.networkMode === "audio"; onOpen: ShellState.openNetwork("audio") }
}
