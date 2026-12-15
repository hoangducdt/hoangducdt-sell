import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../lib/niri.js" as N

// Current keyboard layout (from niri). Click / scroll: next layout.
BarChip {
    readonly property string name: Niri.keyboardLayout
    readonly property bool shown: name !== ""
    visible: shown
    icon: "keyboard"
    text: N.layoutShort(name)   // "English (US)" → "EN"
    onClicked: Niri.action("switch-layout", "next")
    WheelStepper { onStep: d => Niri.action("switch-layout", d > 0 ? "prev" : "next") }
}
