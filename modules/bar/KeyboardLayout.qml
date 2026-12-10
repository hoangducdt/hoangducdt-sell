import QtQuick
import qs.theme
import qs.services
import qs.components

// Current keyboard layout (from niri). Click / scroll: next layout.
BarChip {
    readonly property string name: Niri.keyboardLayout
    readonly property bool shown: name !== ""
    visible: shown
    icon: "keyboard"
    // "English (US)" → "EN", "Vietnamese" → "VI"
    text: name.replace(/\(.*\)/, "").trim().slice(0, 2).toUpperCase()
    onClicked: Niri.action("switch-layout", "next")
    WheelStepper { onStep: d => Niri.action("switch-layout", d > 0 ? "prev" : "next") }
}
