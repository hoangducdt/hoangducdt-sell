import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

Item {
    id: root
    property var item: null
    property real barHeight: 28
    readonly property real maxW: 440
    implicitWidth: Math.min(maxW, row.implicitWidth)
    implicitHeight: barHeight

    RowLayout {
        id: row
        anchors.centerIn: parent
        width: Math.min(root.maxW, implicitWidth)
        spacing: Theme.spacing.small
        MaterialIcon {
            icon: root.item?.icon ?? "notifications"
            fill: 1
            font.pixelSize: Math.round(root.barHeight * 0.55)
            color: root.item?.kind === "record" ? Theme.colors.m3error : Theme.colors.m3primary
        }
        StyledText {
            Layout.maximumWidth: root.maxW * 0.45
            elide: Text.ElideRight
            size: "small"
            font.weight: Font.DemiBold
            text: I18n.tr(root.item?.title ?? "")
        }
        StyledText {
            visible: text !== ""
            Layout.maximumWidth: root.maxW * 0.45
            elide: Text.ElideRight
            size: "small"
            color: Theme.colors.m3onSurfaceVariant
            text: root.item?.sub ?? ""
        }
    }
    MouseArea { anchors.fill: parent; cursorShape: Qt.PointingHandCursor; onClicked: Island.dismiss() }
}
