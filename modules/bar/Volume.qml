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
    text: Audio.label   // percent or dB (6.45)
    active: !Audio.muted
    onClicked: m => m.button === Qt.RightButton ? Audio.toggleMute() : ShellState.openNetwork("audio")

    WheelStepper {
        onStep: d => Audio.wheel(d > 0 ? 1 : -1)   // (reversed when audio.invertScroll)
    }
    HoverOpen { isOpen: ShellState.openPanel === "network" && ShellState.networkMode === "audio"; onOpen: ShellState.openNetwork("audio") }
}
