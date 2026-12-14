import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/emoji.js" as E

// The launcher's emoji picker (":"): a catalogue — recent, then Unicode's groups — with the launcher's own
// list / grid switch (launcher.grid, the person's choice); grid: the emoji here, the selected one's name
// under them; list: the launcher's list shows the rows. The search field, the keys and the rows ([{ emoji, title }]) are the launcher's.
ColumnLayout {
    id: root

    property var rows: []
    property bool gridMode: false
    property int cols: 10
    property int sel: 0
    property string group: ""          // shown while nothing is searched
    property bool searching: false
    signal picked(int index)
    signal groupPicked(string id)
    signal gridToggled()
    // (the pointer only names one: resting where the picker opens, it must not change what Enter copies)
    property int under: -1
    readonly property var named: rows[under] ?? rows[sel] ?? null
    onRowsChanged: under = -1
    function toTop(): void { grid.positionViewAtBeginning(); }

    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        spacing: 4
        Flow {
            Layout.fillWidth: true
            spacing: 4
            Repeater {
                model: E.tabs(Emoji.recent)
                Chip {
                    required property var modelData
                    text: I18n.tr(modelData.label)
                    icon: modelData.icon
                    selected: !root.searching && root.group === modelData.id
                    onClicked: root.groupPicked(modelData.id)
                }
            }
        }
        IconButton {
            Layout.alignment: Qt.AlignTop
            icon: root.gridMode ? "view_list" : "grid_view"
            tooltip: root.gridMode ? I18n.tr("Xem dạng danh sách") : I18n.tr("Xem dạng lưới")
            padding: 6
            onClicked: root.gridToggled()
        }
    }

    GridView {
        id: grid
        SmoothWheel { view: grid }

        Layout.fillWidth: true
        Layout.preferredHeight: Math.min(contentHeight, 6 * cellHeight)
        visible: root.gridMode && count > 0
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        highlightMoveDuration: 0
        cellWidth: width / root.cols
        cellHeight: 56
        currentIndex: root.sel
        model: root.gridMode ? root.rows.length : 0
        delegate: StyledRect {
            id: cell
            required property int index
            readonly property var row: root.rows[index] ?? null
            width: grid.cellWidth - 4
            height: grid.cellHeight - 4
            radius: Theme.rounding.normal
            color: GridView.isCurrentItem ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"
            StyledText { anchors.centerIn: parent; text: cell.row?.emoji ?? ""; font.pixelSize: 30 }
            StateLayer { radius: cell.radius; onActivated: root.picked(cell.index) }
            HoverHandler { onHoveredChanged: if (hovered) root.under = cell.index; else if (root.under === cell.index) root.under = -1 }
        }
    }
    StyledText {
        Layout.fillWidth: true
        visible: root.gridMode && root.rows.length > 0
        text: (root.named?.emoji ?? "") + "   " + (root.named?.title ?? "") + (root.under < 0 ? "  ·  " + I18n.tr("Enter để copy") : "")
        size: "small"
        elide: Text.ElideRight
        color: Theme.colors.m3onSurfaceVariant
    }
}
