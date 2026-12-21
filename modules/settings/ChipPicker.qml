import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components

Flow {
    id: root

    property var options: []
    property var value
    signal picked(var value)

    readonly property real naturalWidth: {
        let w = 0, n = 0;
        for (const c of root.children) if (c.implicitWidth > 0) { w += c.implicitWidth; n++; }
        return w + Math.max(0, n - 1) * root.spacing;
    }

    Layout.fillWidth: true
    Layout.preferredWidth: naturalWidth
    spacing: Theme.spacing.small

    Repeater {
        model: root.options
        StyledRect {
            id: c
            required property var modelData
            readonly property bool sel: root.value === modelData.value
            implicitWidth: row.implicitWidth + 24
            implicitHeight: 34
            radius: Theme.rounding.full
            color: sel ? Theme.colors.m3primary : Theme.tint(Theme.colors.m3surfaceContainerHighest)
            border.width: sel ? 0 : 1
            border.color: Qt.alpha(Theme.colors.m3outlineVariant, 0.6)
            RowLayout {
                id: row
                anchors.centerIn: parent
                spacing: 6
                IconImage { visible: !!c.modelData.image; source: c.modelData.image ?? ""; implicitSize: 18 }
                MaterialIcon { visible: !c.modelData.image && !!c.modelData.icon; icon: c.modelData.icon ?? ""; font.pixelSize: 16; fill: c.sel ? 1 : 0; color: c.sel ? Theme.colors.m3onPrimary : Theme.colors.m3onSurfaceVariant }
                StyledText { text: c.modelData.label; size: "small"; Layout.maximumWidth: 260; font.weight: c.sel ? Font.DemiBold : Font.Normal; color: c.sel ? Theme.colors.m3onPrimary : Theme.colors.m3onSurface }
            }
            StateLayer { radius: c.radius; onActivated: { Sounds.play("tick"); root.picked(c.modelData.value); } }
        }
    }
}
