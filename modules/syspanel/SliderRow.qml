import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets
import qs.theme
import qs.components
import qs.services

RowLayout {
    id: root

    property string icon
    property string image: ""             // app icon shown instead of `icon` (not while muted)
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
        id: iconBtn
        icon: root.image !== "" && !root.muted ? "" : root.icon
        type: root.muted ? "text" : "tonal"
        padding: 6
        onClicked: root.iconClicked()
        IconImage {
            visible: root.image !== "" && !root.muted
            anchors.centerIn: parent
            implicitSize: iconBtn.iconSize + 2   // known at creation, not the parent's laid-out size (4.26)
            source: root.image
        }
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
            onMoved: { root.moved(value); if (root.osd) ShellState.osdLevel(root.icon, root.muted ? "" : root.image, root.label, value); }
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
