import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../../lib/downloads.js" as D

Column {
    id: root
    property var entries: []
    property var picked: []
    signal chosen(var urls)
    spacing: Theme.spacing.small

    RowLayout {
        width: parent.width
        StyledText { Layout.fillWidth: true; size: "small"; color: Theme.colors.m3onSurfaceVariant; text: I18n.tr("Danh sách phát: %1 trên %2 video").arg(root.picked.length).arg(root.entries.length) }
        Chip { text: I18n.tr("Chọn hết"); selected: root.picked.length === root.entries.length; onClicked: root.chosen(selected ? [] : root.entries.map(e => e.url)) }
    }
    ListView {
        width: parent.width
        height: Math.min(contentHeight, 176)
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        model: root.entries
        delegate: StyledRect {
            id: entry
            required property var modelData
            readonly property bool on: root.picked.indexOf(modelData.url) >= 0
            width: ListView.view.width
            height: 34
            radius: Theme.rounding.small
            color: area.containsMouse ? Theme.tint(Theme.colors.m3surfaceContainerHighest) : "transparent"
            RowLayout {
                anchors { fill: parent; leftMargin: 6; rightMargin: 8 }
                MaterialIcon { icon: entry.on ? "check_box" : "check_box_outline_blank"; color: entry.on ? Theme.colors.m3primary : Theme.colors.m3outline }
                StyledText { Layout.fillWidth: true; text: entry.modelData.title || entry.modelData.url }
                StyledText { size: "small"; color: Theme.colors.m3onSurfaceVariant; text: D.clock(entry.modelData.seconds > 0 ? Math.round(entry.modelData.seconds) : -1) }
            }
            StateLayer { id: area; role: Accessible.CheckBox; checked: entry.on; says: entry.modelData.title || entry.modelData.url; onActivated: root.chosen(D.toggled(root.picked, entry.modelData.url)) }
        }
    }
}
