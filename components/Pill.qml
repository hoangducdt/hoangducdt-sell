import QtQuick
import qs.theme

StyledRect {
    property int depth: 0
    property int hPadding: Theme.bar.pillPadding

    radius: Theme.rounding.full
    color: Theme.layer(Theme.colors.m3surfaceContainer, depth)
    border.width: Theme.border.width
    border.color: Qt.alpha(Theme.colors.m3onSurface, Theme.border.opacity)
}
