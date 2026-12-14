import QtQuick
import "segments.js" as S

// The desktop clock's "digital" style on the login screen: seven-segment digits, as
// components/SegmentClock.qml draws them in the shell. segments.js is the shell's lib/segments.js,
// copied in by sddm-install.sh stage.
Row {
    id: root

    property string text: "00:00"
    property real digitHeight: 16
    property real thickness: Math.round(S.thickness(digitHeight))
    property color color: "white"
    // unlit segments: only on big digits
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
            Repeater {
                model: cell.colon ? 2 : 0
                Rectangle {
                    required property int index
                    width: cell.t; height: cell.t; radius: cell.t / 2
                    y: index === 0 ? cell.h * 0.28 : cell.h * 0.66
                    color: root.color
                }
            }
            Repeater {
                model: cell.colon ? [] : S.layout(cell.w, cell.h, cell.t)
                Rectangle {
                    required property var modelData
                    x: Math.round(modelData.x); y: Math.round(modelData.y)
                    width: Math.max(1, Math.round(modelData.x + modelData.w) - Math.round(modelData.x))
                    height: Math.max(1, Math.round(modelData.y + modelData.h) - Math.round(modelData.y))
                    radius: cell.t >= 3 ? cell.t / 2 : 0
                    antialiasing: cell.t >= 3
                    color: cell.on.indexOf(modelData.k) >= 0 ? root.color : root.offColor
                }
            }
        }
    }
}
