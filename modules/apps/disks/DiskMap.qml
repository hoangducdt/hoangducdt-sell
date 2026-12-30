import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/disks.js" as D
import "../../../lib/sysinfo.js" as Sys

Item {
    id: root

    property var segments: []
    property var blocks: ({})
    property string chosen: ""
    signal picked(string key)
    readonly property var sizes: D.widths(segments, width, 4, 64)

    implicitHeight: 72
    Row {
        anchors.fill: parent
        spacing: 4
        Repeater {
            model: root.segments
            StyledRect {
                id: box
                required property var modelData
                required property int index
                readonly property var block: root.blocks[modelData.blockPath] ?? null
                readonly property bool free: modelData.kind === "free"
                readonly property bool on: root.chosen === D.segmentKey(modelData)
                width: root.sizes[index] ?? 0
                height: parent.height
                radius: Theme.rounding.small
                color: on ? Theme.colors.m3primaryContainer : free ? "transparent" : Theme.colors.m3secondaryContainer
                border.width: on ? 2 : free ? 1 : 0
                border.color: on ? Theme.colors.m3primary : Theme.colors.m3outlineVariant
                Column {
                    anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; margins: 6 }
                    StyledText { width: parent.width; horizontalAlignment: Text.AlignHCenter; elide: Text.ElideRight; font.weight: Font.Medium; text: box.free || box.modelData.kind === "extended" ? I18n.tr(D.segmentLabel(box.modelData, root.blocks)) : D.segmentLabel(box.modelData, root.blocks) }
                    StyledText { width: parent.width; horizontalAlignment: Text.AlignHCenter; elide: Text.ElideRight; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: [Sys.formatBytes(box.modelData.size), D.fsName(box.block)].filter(x => x).join(" · ") }
                }
                StateLayer { onActivated: root.picked(D.segmentKey(box.modelData)) }
            }
        }
    }
}
