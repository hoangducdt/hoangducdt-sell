import QtQuick
import qs.theme

// Material Symbols ligature icon. `icon` is the symbol name, e.g. "volume_up".
// If the font is missing, shows `fallback` (a Nerd Font glyph) instead.
StyledText {
    property string icon
    property string fallback: ""
    property real fill: 0
    property int grade: Theme.light ? 0 : -25

    text: Theme.hasMaterialSymbols ? icon : fallback
    font.family: Theme.hasMaterialSymbols ? "Material Symbols Rounded" : Theme.monoFamily
    font.pixelSize: Theme.fontSize.large
    // FILL exactly 1 renders broken, patchy contours with Qt's default (distance field) text
    // rendering (Qt 6.12); 0.99 looks the same and renders clean
    font.variableAxes: Theme.hasMaterialSymbols ? ({ FILL: Math.min(fill, 0.99).toFixed(2), GRAD: grade, opsz: fontInfo.pixelSize, wght: fontInfo.weight }) : ({})
    horizontalAlignment: Text.AlignHCenter
    elide: Text.ElideNone

    Behavior on fill {
        Anim { kind: "effects" }
    }
}
