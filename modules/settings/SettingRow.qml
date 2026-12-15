import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components

// icon · title + description · control (default property → right side)
StyledRect {
    id: root

    property string icon: ""
    property string image: ""      // an icon image (e.g. an app's) instead of `icon`
    property string title
    property string description: ""
    default property alias control: slot.data

    Layout.fillWidth: true
    implicitHeight: Math.max(60, row.implicitHeight + Theme.padding.normal * 2)
    radius: Theme.rounding.normal
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
    // controls wider than about half the row go under the text (else the text is squeezed into a
    // narrow column)
    readonly property bool stacked: slot.implicitWidth > (root.width - Theme.padding.large * 2) * 0.55

    GridLayout {
        id: row
        anchors.left: parent.left; anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
        anchors.leftMargin: Theme.padding.large
        anchors.rightMargin: Theme.padding.large
        columns: 3
        columnSpacing: Theme.spacing.large
        rowSpacing: Theme.spacing.small

        IconImage { Layout.row: 0; Layout.column: 0; visible: root.image !== ""; source: root.image; implicitSize: Theme.fontSize.large + 6 }
        MaterialIcon { Layout.row: 0; Layout.column: 0; visible: root.icon !== "" && root.image === ""; icon: root.icon; color: Theme.colors.m3primary; font.pixelSize: Theme.fontSize.large + 2 }
        // takes only what the controls leave (preferredWidth 1): long titles/descriptions wrap
        // instead of pushing the row past the panel edge
        ColumnLayout {
            Layout.row: 0; Layout.column: 1
            Layout.columnSpan: root.stacked ? 2 : 1
            Layout.fillWidth: true
            Layout.preferredWidth: 1
            spacing: 0
            StyledText { Layout.fillWidth: true; text: I18n.tr(root.title); font.weight: Font.DemiBold; wrapMode: Text.Wrap }
            StyledText { Layout.fillWidth: true; visible: text !== ""; text: I18n.tr(root.description); size: "small"; color: Theme.colors.m3onSurfaceVariant; wrapMode: Text.Wrap; elide: Text.ElideNone }
        }
        RowLayout {
            id: slot
            Layout.row: root.stacked ? 1 : 0
            Layout.column: root.stacked ? 1 : 2
            Layout.columnSpan: root.stacked ? 2 : 1
            Layout.bottomMargin: root.stacked ? Theme.padding.small : 0
            // under the text the controls get the whole width: a Flow of chips inside wraps there
            // instead of running past the panel edge
            Layout.fillWidth: root.stacked
            spacing: Theme.spacing.small
        }
    }
}
