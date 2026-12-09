import QtQuick
import qs.theme

// One device's row: a coloured label (GPU model / CPU) then its cells (load, temperature, power) —
// a cell nobody could read (empty text) is left out.
Row {
    id: root
    property string label: ""
    property var cells: []            // strings
    property color accent: Theme.colors.m3primary
    property real s: 1
    property bool compact: false
    spacing: 8 * s

    Rectangle {
        anchors.verticalCenter: parent.verticalCenter
        width: lbl.implicitWidth + 10 * root.s
        height: lbl.implicitHeight + 4 * root.s
        radius: 4 * root.s
        color: Qt.alpha(root.accent, 0.22)
        border.color: root.accent
        border.width: Math.max(1, root.s)
        Text {
            id: lbl
            textFormat: Text.PlainText
            anchors.centerIn: parent
            text: root.label
            color: root.accent
            font.family: Theme.fontFamily
            font.pixelSize: 12 * root.s
            font.weight: Font.Bold
        }
    }
    Repeater {
        model: root.cells.filter(c => c !== "")
        Text {
            required property string modelData
            textFormat: Text.PlainText
            anchors.verticalCenter: parent.verticalCenter
            text: modelData
            color: Theme.colors.m3onSurface
            font.family: Theme.monoFamily
            font.pixelSize: (root.compact ? 13 : 14) * root.s
            font.weight: Font.DemiBold
        }
    }
}
