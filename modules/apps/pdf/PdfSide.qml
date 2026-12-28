import QtQuick
import QtQuick.Window
import qs.theme
import qs.services
import qs.components
import "../../../lib/pdf.js" as P

StyledRect {
    id: root

    required property var reader
    property string mode: "thumbs"
    property var pages: []
    property var outline: []
    property int current: 0
    property var shut: ({})
    readonly property var rows: P.openRows(outline, shut)
    readonly property int section: P.section(outline, current)
    signal chosen(string mode)
    signal picked(int page, real y)
    signal linked(var link)

    color: Theme.colors.m3surfaceContainer
    onOutlineChanged: shut = {}
    onSectionChanged: { const i = rows.findIndex(r => r.index === section); if (i >= 0) list.positionViewAtIndex(i, ListView.Contain); }
    onCurrentChanged: if (visible) thumbs.positionViewAtIndex(current, ListView.Contain)
    onVisibleChanged: if (visible) Qt.callLater(() => thumbs.positionViewAtIndex(root.current, ListView.Center))

    Row {
        id: tabs
        anchors { top: parent.top; topMargin: Theme.padding.normal; horizontalCenter: parent.horizontalCenter }
        spacing: Theme.spacing.small
        Chip { icon: "toc"; text: I18n.tr("Mục lục"); selected: root.mode === "outline"; onClicked: root.chosen("outline") }
        Chip { icon: "grid_view"; text: I18n.tr("Trang"); selected: root.mode === "thumbs"; onClicked: root.chosen("thumbs") }
    }
    StyledText {
        anchors { left: parent.left; right: parent.right; top: tabs.bottom; margins: Theme.padding.large }
        visible: root.mode === "outline" && root.outline.length === 0
        text: I18n.tr("Tài liệu không có mục lục")
        color: Theme.colors.m3onSurfaceVariant
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
    }
    ListView {
        id: list
        visible: root.mode === "outline"
        anchors { left: parent.left; right: parent.right; top: tabs.bottom; bottom: parent.bottom; margins: Theme.padding.normal }
        clip: true
        model: root.rows
        boundsBehavior: Flickable.StopAtBounds
        SmoothWheel { view: list }
        delegate: Rectangle {
            id: row
            required property var modelData
            width: list.width
            height: 32
            radius: Theme.rounding.small
            color: modelData.index === root.section ? Qt.alpha(Theme.colors.m3primary, 0.2) : over.containsMouse ? Qt.alpha(Theme.colors.m3onSurface, 0.08) : "transparent"
            MouseArea {
                id: over
                anchors.fill: parent
                hoverEnabled: true
                onClicked: { const o = root.outline[row.modelData.index]; if (o.page !== undefined) root.picked(o.page, o.y); else if (o.uri) root.linked(o); }
            }
            MaterialIcon {
                id: arrow
                x: Math.min(row.modelData.depth, 8) * 14 + 2
                anchors.verticalCenter: parent.verticalCenter
                visible: row.modelData.kids
                icon: row.modelData.shut ? "chevron_right" : "expand_more"
                font.pixelSize: 18
                MouseArea { anchors.fill: parent; onClicked: root.shut = Object.assign({}, root.shut, { [row.modelData.index]: !row.modelData.shut }) }
            }
            StyledText { anchors { left: parent.left; leftMargin: arrow.x + 22; right: number.left; rightMargin: Theme.spacing.small; verticalCenter: parent.verticalCenter } text: row.modelData.title; elide: Text.ElideRight }
            StyledText { id: number; anchors { right: parent.right; rightMargin: Theme.padding.small; verticalCenter: parent.verticalCenter } text: row.modelData.page >= 0 ? row.modelData.page + 1 : ""; size: "small"; color: Theme.colors.m3onSurfaceVariant }
        }
    }
    ListView {
        id: thumbs
        visible: root.mode === "thumbs"
        anchors { left: parent.left; right: parent.right; top: tabs.bottom; bottom: parent.bottom; margins: Theme.padding.normal }
        clip: true
        model: visible ? root.pages.length : 0
        spacing: Theme.spacing.small
        boundsBehavior: Flickable.StopAtBounds
        onCountChanged: if (count) Qt.callLater(() => positionViewAtIndex(root.current, ListView.Center))
        SmoothWheel { view: thumbs }
        delegate: Item {
            id: cell
            required property int index
            readonly property var size: root.pages[index] ?? [595, 842]
            readonly property real unit: Math.min(130 / size[0], 170 / size[1])
            width: thumbs.width
            height: size[1] * unit + 30
            Rectangle {
                anchors { horizontalCenter: parent.horizontalCenter; top: parent.top; topMargin: 3 }
                width: cell.size[0] * cell.unit + 6
                height: cell.size[1] * cell.unit + 6
                radius: 4
                color: cell.index === root.current ? Theme.colors.m3primary : Theme.colors.m3outlineVariant
                Rectangle { anchors { fill: parent; margins: cell.index === root.current ? 3 : 2 } color: "white" }
                PdfPicture { anchors { fill: parent; margins: 3 } reader: root.reader; page: cell.index; detail: cell.unit * Screen.devicePixelRatio; rank: 3 }
            }
            StyledText { anchors { horizontalCenter: parent.horizontalCenter; bottom: parent.bottom } text: cell.index + 1; size: "small"; color: Theme.colors.m3onSurfaceVariant }
            MouseArea { anchors.fill: parent; onClicked: root.picked(cell.index, 0) }
        }
    }
}
