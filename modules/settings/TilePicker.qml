import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

Flow {
    id: root

    property var options: []
    property var value
    property Component preview
    property bool translate: true
    property real tileWidth: 168
    property real previewHeight: 64
    property int hot: -1
    signal picked(var value)

    Layout.fillWidth: true
    spacing: Theme.spacing.small

    Repeater {
        model: root.options
        StyledRect {
            id: tile
            required property var modelData
            required property int index
            readonly property bool sel: root.value === modelData.value
            readonly property bool off: modelData.disabled === true
            opacity: off ? 0.4 : 1
            width: root.tileWidth
            height: root.previewHeight + 36
            radius: Theme.rounding.normal
            color: sel ? Qt.alpha(Theme.colors.m3primary, 0.14) : Theme.colors.m3surfaceContainerHighest
            border.width: sel ? 2 : 1
            border.color: sel ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3outlineVariant, 0.6)

            HoverHandler { onHoveredChanged: { if (hovered) root.hot = tile.index; else if (root.hot === tile.index) root.hot = -1; } }
            Item {
                x: 6; y: 6
                width: parent.width - 12
                height: root.previewHeight
                clip: true
                Loader {
                    anchors.centerIn: parent
                    sourceComponent: root.preview
                    property var optValue: tile.modelData.value
                    property bool optSelected: tile.sel
                    property bool optPlaying: root.hot === -1 ? tile.sel : root.hot === tile.index
                    property real availWidth: parent.width
                    property real availHeight: parent.height
                }
            }
            StyledText {
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 8
                anchors.horizontalCenter: parent.horizontalCenter
                width: parent.width - 12
                horizontalAlignment: Text.AlignHCenter
                text: (root.translate ? I18n.tr(tile.modelData.label) : tile.modelData.label)
                    + (tile.off && tile.modelData.note ? " · " + I18n.tr(tile.modelData.note) : "")
                size: "small"
                font.weight: tile.sel ? Font.Bold : Font.Normal
                color: tile.sel ? Theme.colors.m3primary : Theme.colors.m3onSurface
                elide: Text.ElideRight
            }
            StateLayer { radius: tile.radius; disabled: tile.off; onActivated: root.picked(tile.modelData.value) }
        }
    }
}
