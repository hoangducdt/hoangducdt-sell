import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components

ColumnLayout {
    id: root

    property var cores: []
    property var coreHist: ({})
    property var coreKernelHist: ({})
    property bool showKernel: false

    visible: cores.length > 0
    Layout.fillWidth: true
    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        StyledText {
            Layout.fillWidth: true
            text: I18n.tr("Tải theo từng nhân CPU")
            font.weight: Font.DemiBold
        }
        Chip {
            icon: "memory"
            text: I18n.tr("Thời gian nhân")
            selected: root.showKernel
            onClicked: root.showKernel = !root.showKernel
        }
    }

    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: ScriptModel { values: root.cores.map(c => c.id) }
            StyledRect {
                id: tile
                required property var modelData
                readonly property var live: root.cores.find(c => c.id === modelData) || ({ id: modelData, pct: 0 })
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
                    seriesA: root.coreHist[tile.modelData] || []
                    seriesB: root.showKernel ? (root.coreKernelHist[tile.modelData] || []) : []
                    maxVal: 100
                    colorA: tile.live.pct >= 85 ? Theme.colors.m3error : tile.live.pct >= 60 ? Theme.colors.m3tertiary : Theme.colors.m3primary
                    colorB: Theme.colors.m3error
                }

                RowLayout {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.top: parent.top
                    anchors.leftMargin: 8
                    anchors.rightMargin: 8
                    anchors.topMargin: 4
                    StyledText {
                        text: "C" + tile.modelData
                        size: "small"
                        color: Theme.colors.m3onSurfaceVariant
                        font.family: Theme.monoFamily
                    }
                    Item { Layout.fillWidth: true }
                    StyledText {
                        text: Math.round(tile.live.pct) + "%"
                        size: "small"
                        font.family: Theme.monoFamily
                    }
                }
            }
        }
    }
}
