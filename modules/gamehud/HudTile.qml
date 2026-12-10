import QtQuick
import qs.theme

// One box of the Game HUD's table (the sample layout): no fill of its own, the value in large type,
// its unit / label small at the top right. Sizes are in the layout's units (u px each).
Item {
    id: root
    property real u: 2
    property real cols: 30            // width / height in layout units
    property real rows: 18
    property string value: ""
    property string unit: ""          // small, top right ("%", "°C", "W", "FPS", "AVG"…)
    property color accent: "#76B900"  // outline (and the value, when tinted)
    property color valueColor: Theme.deskColors.m3onSurface
    property real size: 100           // value size, % of the base type (the sample's Size)
    property int align: Text.AlignHCenter
    property bool bold: true

    width: cols * u
    height: rows * u

    // the grid's inner lines: each box draws only its right / bottom edge (the frame draws the outside),
    // so every line between two boxes is drawn once — one seamless table
    property bool rightLine: true
    property bool bottomLine: false
    readonly property real lw: Math.max(1, Math.round(u / 2))
    Rectangle { visible: root.rightLine; x: root.width - root.lw; width: root.lw; height: root.height; color: root.accent }
    Rectangle { visible: root.bottomLine; y: root.height - root.lw; width: root.width; height: root.lw; color: root.accent }
    // the base type: 9 px at the sample's zoom 2 = 18 px at scale 1 (u = 2)
    readonly property real base: 9 * u
    Text {
        id: v
        textFormat: Text.PlainText
        anchors.verticalCenter: parent.verticalCenter
        // the room the unit leaves; a value too long for it (a long GPU model) shrinks to fit
        x: 2 * root.u
        width: root.width - 4 * root.u - (unitText.visible ? unitText.width + root.u : 0)
        horizontalAlignment: root.align
        fontSizeMode: Text.HorizontalFit
        minimumPixelSize: root.base * 0.5
        text: root.value
        color: root.valueColor
        font.family: Theme.fontFamily
        font.pixelSize: root.base * root.size / 100
        font.weight: root.bold ? Font.Bold : Font.Medium
        style: Text.Outline
        styleColor: Qt.alpha("#000000", 0.75)
    }
    Text {
        id: unitText
        textFormat: Text.PlainText
        visible: root.unit !== ""
        anchors.right: parent.right
        anchors.rightMargin: 2 * root.u
        y: root.lw + root.u / 2      // close under the top edge, like the sample's units
        text: root.unit
        color: root.valueColor
        font.family: Theme.fontFamily
        font.pixelSize: root.base * 0.8
        font.weight: Font.DemiBold
        style: Text.Outline
        styleColor: Qt.alpha("#000000", 0.75)
    }
}
