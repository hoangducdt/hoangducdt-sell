import QtQuick
import qs.config
import qs.theme
import qs.components

StyledText {
    id: root
    property string by
    property string sort
    size: "small"
    horizontalAlignment: Text.AlignRight
    font.weight: sort === by ? Font.DemiBold : Font.Normal
    color: sort === by ? Theme.colors.m3primary : Theme.colors.m3outline
    TapHandler { onTapped: Config.set("dashboard.perf.sort", root.by) }
    HoverHandler { cursorShape: Qt.PointingHandCursor }
}
