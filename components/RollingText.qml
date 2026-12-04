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
    // characters from this index on change at once, without rolling (-1: all roll). Seconds: a roll
    // every second is ~27 frames a second of the whole window (audit 3 R5#1, ~1.3 % CPU on two bars)
    property int stillFrom: -1

    Repeater {
        model: root.text.split("")
        Item {
            id: cell
            required property string modelData
            required property int index
            readonly property bool digit: /[0-9]/.test(modelData)
            width: digit ? probe.advanceWidth : other.implicitWidth
            height: probe.height
            clip: true
            TextMetrics { id: probe; text: "0"; font.pixelSize: root.pixelSize; font.weight: root.weight; font.family: root.family }
            Column {
                visible: cell.digit
                y: -Number(cell.modelData) * probe.height
                Behavior on y { enabled: root.stillFrom < 0 || cell.index < root.stillFrom; NumberAnimation { duration: 450; easing.type: Easing.OutBack; easing.overshoot: 1.2 } }
                Repeater {
                    model: 10
                    Text {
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
            Text {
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
