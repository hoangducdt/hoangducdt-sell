import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/netusage.js" as N

RowLayout {
    id: root

    readonly property var days: NetUsage.recent(14)
    readonly property real peak: Math.max(1, ...days.map(d => d.rx + d.tx))
    property int hovered: -1
    readonly property var shown: hovered >= 0 ? days[hovered] : null
    spacing: Theme.spacing.large

    ColumnLayout {
        Layout.fillWidth: true
        spacing: 2
        Repeater {
            model: [
                { label: root.shown ? root.shown.day.split("-").reverse().slice(0, 2).join("/") : I18n.tr("Hôm nay"), sum: root.shown ?? NetUsage.today, limit: 0 },
                { label: I18n.tr("Tháng này"), sum: NetUsage.month, limit: NetUsage.limitGB }
            ]
            RowLayout {
                id: line
                required property var modelData
                spacing: Theme.spacing.small
                StyledText { Layout.preferredWidth: 74; text: line.modelData.label; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                StyledText { Layout.preferredWidth: 74; text: "↓ " + N.human(line.modelData.sum.rx); size: "small"; color: Theme.colors.m3primary }
                StyledText { Layout.preferredWidth: 74; text: "↑ " + N.human(line.modelData.sum.tx); size: "small"; color: Theme.colors.m3tertiary }
                StyledText {
                    readonly property real used: line.modelData.limit > 0 ? (line.modelData.sum.rx + line.modelData.sum.tx) / (line.modelData.limit * 1e9) : 0
                    visible: line.modelData.limit > 0
                    text: Math.round(used * 100) + "% / " + line.modelData.limit + " GB"; size: "small"
                    color: used >= 0.8 ? Theme.colors.m3error : Theme.colors.m3onSurfaceVariant
                }
            }
        }
    }
    Row {
        id: bars
        Repeater {
            model: root.days
            Item {
                id: bar
                required property var modelData
                required property int index
                width: 13; height: 40
                Rectangle {
                    id: down
                    anchors.bottom: parent.bottom
                    width: parent.width - 3; radius: 2
                    height: Math.max(2, bar.height * bar.modelData.rx / root.peak)
                    color: bar.modelData.rx + bar.modelData.tx > 0 ? Theme.colors.m3primary : Theme.colors.m3outlineVariant
                    opacity: root.hovered < 0 || root.hovered === bar.index ? 1 : 0.5
                }
                Rectangle {
                    anchors.bottom: down.top
                    width: parent.width - 3; radius: 2
                    height: Math.min(bar.height - down.height, bar.height * bar.modelData.tx / root.peak)
                    color: Theme.colors.m3tertiary
                    opacity: down.opacity
                }
                HoverHandler { onHoveredChanged: if (hovered) root.hovered = bar.index; else if (root.hovered === bar.index) root.hovered = -1 }
            }
        }
    }
}
