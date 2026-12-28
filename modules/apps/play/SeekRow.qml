import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import qs.theme
import qs.components
import "../../../lib/datefmt.js" as Df

RowLayout {
    id: root

    property real position: 0
    property real length: 0
    property bool seekable: false
    readonly property bool dragging: slider.pressed
    signal sought(real ms)

    spacing: Theme.spacing.normal

    StyledText { Layout.preferredWidth: 58; horizontalAlignment: Text.AlignRight; text: Df.duration((slider.pressed ? slider.value : root.position) / 1000); color: Theme.colors.m3onSurfaceVariant }
    StyledSlider {
        id: slider
        Layout.fillWidth: true
        focusPolicy: Qt.NoFocus
        enabled: root.seekable
        from: 0
        to: Math.max(1, root.length)
        onMoved: late.restart()
        onPressedChanged: if (!pressed) { late.stop(); root.sought(value); }
        Binding { target: slider; property: "value"; value: root.position; when: !slider.pressed; restoreMode: Binding.RestoreNone }
        Timer { id: late; interval: 120; onTriggered: root.sought(slider.value) }
        HoverHandler { id: hover }
        StyledRect {
            readonly property real share: Math.max(0, Math.min(1, (hover.point.position.x - 9) / Math.max(1, slider.width - 18)))
            visible: hover.hovered && root.length > 0
            x: Math.max(0, Math.min(slider.width - width, hover.point.position.x - width / 2))
            y: -height - 6
            width: tip.implicitWidth + Theme.padding.normal * 2
            height: 26
            radius: height / 2
            color: Theme.colors.m3surfaceContainerHighest
            StyledText { id: tip; anchors.centerIn: parent; text: Df.duration(parent.share * root.length / 1000) }
        }
    }
    StyledText { Layout.preferredWidth: 58; text: Df.duration(root.length / 1000); color: Theme.colors.m3onSurfaceVariant }
}
