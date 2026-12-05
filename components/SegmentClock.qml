import QtQuick
import qs.theme
import "../lib/segments.js" as S

// LCD-style text ("12:34") drawn with seven-segment digits: font-independent.
Row {
    id: root

    property string text: "00:00"
    property real digitHeight: 16
    property real thickness: Math.round(S.thickness(digitHeight))
    property color color: Theme.colors.m3primary
    // unlit segments: only on big digits — on small ones the ghost "8"s blur into noise
    property color offColor: Qt.alpha(color, digitHeight >= 20 ? 0.1 : 0)

    spacing: Math.round(thickness * 1.2)

    Repeater {
        model: root.text.split("")
        Item {
            id: cell
            required property string modelData
            readonly property bool colon: modelData === ":"
            readonly property string on: S.segments(modelData)
            readonly property real w: colon ? root.thickness : S.digitWidth(root.digitHeight)
            readonly property real h: root.digitHeight
            readonly property real t: root.thickness
            width: w
            height: h

            // Colon: two dots
            Repeater {
                model: cell.colon ? 2 : 0
                Rectangle {
                    required property int index
                    width: cell.t; height: cell.t; radius: cell.t / 2
                    y: index === 0 ? cell.h * 0.28 : cell.h * 0.66
                    color: root.color
                }
            }
            // Segments a..g: [x, y, width, height]
            Repeater {
                model: cell.colon ? [] : S.layout(cell.w, cell.h, cell.t)
                Rectangle {
                    required property var modelData
                    // whole pixels: half-pixel edges blur small digits
                    x: Math.round(modelData.x); y: Math.round(modelData.y)
                    width: Math.max(1, Math.round(modelData.x + modelData.w) - Math.round(modelData.x))
                    height: Math.max(1, Math.round(modelData.y + modelData.h) - Math.round(modelData.y))
                    // crisp square ends when small (a 1 px radius turns 2 px strokes into dots)
                    radius: cell.t >= 3 ? cell.t / 2 : 0
                    antialiasing: cell.t >= 3
                    color: cell.on.indexOf(modelData.k) >= 0 ? root.color : root.offColor
                }
            }
        }
    }
}
