import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/locks.js" as L

// Num / Caps / Scroll Lock from the keyboard LEDs (services/Locks.qml): 1 · A · S, lit when on.
// Hidden until the LEDs have been read (no keyboard with lock LEDs: nothing to show).
BarChip {
    id: root
    readonly property var keys: L.chipKeys({ num: Locks.num, caps: Locks.caps, scroll: Locks.scroll })
    readonly property bool shown: Locks.ready
    visible: shown
    interactive: false
    icon: "keyboard_lock"
    trailing: Component {
        GridLayout {
            flow: root.vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
            rows: root.vertical ? -1 : 1
            columns: root.vertical ? 1 : -1
            rowSpacing: 2
            columnSpacing: 3
            Repeater {
                model: root.keys
                StyledRect {
                    required property var modelData
                    implicitWidth: Math.max(implicitHeight, k.implicitWidth + 6)
                    implicitHeight: k.implicitHeight + 2
                    radius: Theme.rounding.small
                    color: modelData.on ? Theme.colors.m3primary : "transparent"
                    border.width: modelData.on ? 0 : 1
                    border.color: Theme.colors.m3outlineVariant
                    StyledText {
                        id: k
                        anchors.centerIn: parent
                        text: parent.modelData.label
                        size: "small"
                        font.weight: Font.DemiBold
                        color: parent.modelData.on ? Theme.colors.m3onPrimary : Theme.colors.m3outline
                    }
                }
            }
        }
    }
    Component.onCompleted: Locks.barUsers++
    Component.onDestruction: Locks.barUsers--
}
