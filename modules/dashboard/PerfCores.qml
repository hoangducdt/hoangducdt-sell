import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

ColumnLayout {
    id: root

    property var cores: []
    property var coreHist: ({})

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
                width: 108
                height: 50
                radius: Theme.rounding.small
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)

                PerfSparkline {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    anchors.margins: 4
                    height: 22
                    seriesA: root.coreHist[tile.modelData.id] || []
                    maxVal: 100
                    colorA: tile.modelData.pct >= 85 ? Theme.colors.m3error : tile.modelData.pct >= 60 ? Theme.colors.m3tertiary : Theme.colors.m3primary
                }

                RowLayout {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.leftMargin: 8
                    anchors.rightMargin: 8
                    anchors.topMargin: 4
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
