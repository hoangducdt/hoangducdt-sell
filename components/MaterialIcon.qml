import QtQuick
import qs.theme

StyledText {
    property string icon
    property string fallback: ""
    property real fill: 0
    property int grade: Theme.light ? 0 : -25

    text: Theme.hasMaterialSymbols ? icon : fallback
    font.family: Theme.hasMaterialSymbols ? "Material Symbols Rounded" : Theme.monoFamily
    font.pixelSize: Theme.fontSize.large
    font.variableAxes: Theme.hasMaterialSymbols ? ({ FILL: Math.min(fill, 0.99).toFixed(2), GRAD: grade, opsz: fontInfo.pixelSize, wght: fontInfo.weight }) : ({})
    horizontalAlignment: Text.AlignHCenter
    elide: Text.ElideNone

    Behavior on fill {
        Anim { kind: "effects" }
    }
}
