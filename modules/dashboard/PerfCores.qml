import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

ColumnLayout {
    id: root

    property var cores: []

    visible: cores.length > 0
    Layout.fillWidth: true
    spacing: Theme.spacing.small

    StyledText {
        text: I18n.tr("Tải theo từng nhân CPU")
        font.weight: Font.DemiBold
    }

    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: root.cores
            StyledRect {
                id: tile
                required property var modelData
                width: 96
                height: 36
                radius: Theme.rounding.small
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)

                Rectangle {
                    anchors.left: parent.left
                    anchors.bottom: parent.bottom
                    height: 4
                    radius: 2
                    width: Math.max(0, Math.min(1, tile.modelData.pct / 100)) * parent.width
                    color: tile.modelData.pct >= 85 ? Theme.colors.m3error : tile.modelData.pct >= 60 ? Theme.colors.m3tertiary : Theme.colors.m3primary
                    Behavior on width { NumberAnimation { duration: Theme.anim.fast } }
                }

                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 8
                    anchors.rightMargin: 8
                    anchors.bottomMargin: 4
                    StyledText {
                        text: "C" + tile.modelData.id
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                        font.family: Theme.monoFamily
                    }
                    Item { Layout.fillWidth: true }
                    StyledText {
                        text: Math.round(tile.modelData.pct) + "%"
                        size: "small"
                        font.family: Theme.monoFamily
                    }
                }
            }
        }
    }
}
