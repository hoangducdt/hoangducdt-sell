import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.components

// 6.73.1: a label widget — a Material Symbols icon + a short text, on a rounded pill or straight
// on the wallpaper. `body` is the WidgetBody (its op(…) and palette).
Item {
    id: root
    required property Item body
    readonly property real px: body.op("size") ?? 22
    readonly property string al: body.op("align") ?? "left"
    readonly property bool pill: body.op("pill") === true

    StyledRect {
        id: bg
        visible: root.pill
        width: Math.min(root.width, row.implicitWidth + root.px * 1.4)
        height: Math.min(root.height, row.implicitHeight + root.px * 0.7)
        x: root.al === "left" ? 0 : root.al === "right" ? root.width - width : (root.width - width) / 2
        anchors.verticalCenter: parent.verticalCenter
        radius: height / 2
        color: Qt.alpha(root.body.pal.m3primaryContainer, Theme.light ? 0.9 : 0.75)
    }
    RowLayout {
        id: row
        x: root.pill ? bg.x + (bg.width - width) / 2 : root.al === "left" ? 0 : root.al === "right" ? root.width - width : (root.width - width) / 2
        width: Math.min(implicitWidth, root.width - (root.pill ? root.px * 1.4 : 0))
        anchors.verticalCenter: parent.verticalCenter
        spacing: root.px * 0.4
        MaterialIcon {
            visible: (root.body.op("icon") ?? "") !== ""
            icon: root.body.op("icon") ?? ""
            fill: 1
            font.pixelSize: root.px * 1.15
            color: root.pill ? root.body.pal.m3onPrimaryContainer : root.body.pal.m3primary
            style: root.pill ? Text.Normal : Text.Raised; styleColor: Qt.alpha("#000000", 0.25)
        }
        StyledText {
            Layout.fillWidth: true
            text: root.body.op("text") ?? ""
            elide: Text.ElideRight
            font.pixelSize: root.px
            font.weight: Font.DemiBold
            color: root.pill ? root.body.pal.m3onPrimaryContainer : root.body.pal.m3onSurface
            style: root.pill ? Text.Normal : Text.Raised; styleColor: Qt.alpha("#000000", 0.3)
        }
    }
}
