import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.components
import qs.services

RowLayout {
    id: root

    property string icon
    property string label: ""
    property real value: 0
    property bool muted: false
    property bool expandable: false        // shows a chevron (e.g. device picker)
    property bool expanded: false
    property bool osd: true                // dragging shows the level in the OSD
    signal moved(real value)
    signal iconClicked
    signal toggleExpand

    spacing: Theme.spacing.normal

    IconButton {
        icon: root.icon
        type: root.muted ? "text" : "tonal"
        padding: 6
        onClicked: root.iconClicked()
    }
    ColumnLayout {
        Layout.fillWidth: true
        Layout.preferredWidth: 1      // don't let a long label widen the whole panel
        spacing: 0
        StyledText {
            visible: root.label !== ""
            Layout.fillWidth: true
            Layout.preferredWidth: 1
            elide: Text.ElideRight
            text: root.label
            size: "small"
            color: Theme.colors.m3onSurfaceVariant
        }
        StyledSlider {
            Layout.fillWidth: true
            from: 0
            to: 1
            value: root.value
            onMoved: { root.moved(value); if (root.osd) ShellState.osdLevel(root.icon, "", root.label, value); }
        }
    }
    StyledText {
        Layout.preferredWidth: 40
        horizontalAlignment: Text.AlignRight
        text: root.muted ? I18n.tr("Tắt") : Math.round(root.value * 100) + "%"
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
    }
    IconButton {
        visible: root.expandable
        icon: root.expanded ? "expand_less" : "expand_more"
        padding: 2
        onClicked: root.toggleExpand()
    }
}
