import QtQuick
import qs.theme

// Odometer text: each digit is a strip 0–9 that rolls to its value; other characters are static.
Row {
    id: root

    property string text: "00:00"
    property real pixelSize: Theme.fontSize.normal
    property int weight: Font.Bold
    property color color: Theme.colors.m3onSurface
    property string family: Theme.fontFamily
    // characters from this index on change at once, without rolling (-1: all roll): seconds
    property int stillFrom: -1

    // one cell per character, kept while the length stays: each reads its character by index (a
    // model of characters made every cell — 10 Texts each — anew at every change: ~100 objects a
    // second per clock with seconds, ~2 % CPU on two bars — audit 3 R5#1)
    Repeater {
        model: root.text.length
        Item {
            id: cell
            required property int index
            readonly property string modelData: root.text.charAt(index)
            readonly property bool digit: /[0-9]/.test(modelData)
            width: digit ? probe.advanceWidth : other.implicitWidth
            height: probe.height
            clip: true
            TextMetrics { id: probe; text: "0"; font.pixelSize: root.pixelSize; font.weight: root.weight; font.family: root.family }
            Column {
                visible: cell.digit
                y: -Number(cell.modelData) * probe.height
                // follows Theme.animScale: off with reduce motion (it ran at every minute tick, on every screen)
                Behavior on y { enabled: Theme.animScale > 0 && (root.stillFrom < 0 || cell.index < root.stillFrom); NumberAnimation { duration: Math.round(450 * Theme.animScale); easing.type: Easing.OutBack; easing.overshoot: 1.2 } }
                Repeater {
                    model: 10
                    Text { textFormat: Text.PlainText;
                        required property int index
                        width: probe.advanceWidth
                        height: probe.height
                        horizontalAlignment: Text.AlignHCenter
                        text: index
                        color: root.color
                        font.pixelSize: root.pixelSize
                        font.weight: root.weight
                        font.family: root.family
                    }
                }
            }
            Text { textFormat: Text.PlainText;
                id: other
                visible: !cell.digit
                text: cell.modelData
                color: root.color
                font.pixelSize: root.pixelSize
                font.weight: root.weight
                font.family: root.family
            }
        }
    }
}
