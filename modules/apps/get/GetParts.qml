import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../../lib/downloads.js" as D
import "../../../lib/sysinfo.js" as Sys

ColumnLayout {
    id: root

    property var job: ({})
    property var detail: null
    property string look: "map"
    signal styled(string look)
    readonly property var pieces: D.pieces(detail, job.state)
    property bool withDone: false
    readonly property int finished: pieces.filter(p => p.state === "done").length
    readonly property var rows: D.listedPieces(pieces, withDone)
    readonly property int rowHeight: look === "bars" ? 38 : 26
    readonly property real shownRows: Math.min(rows.length, 6)

    function tint(state: string): color {
        const c = Theme.colors;
        return ({ done: c.m3primary, run: Qt.alpha(c.m3primary, 0.5), new: Qt.alpha(c.m3primary, 0.5), slow: c.m3tertiary, paused: Qt.alpha(c.m3primary, 0.5), failed: c.m3error, left: Qt.alpha(c.m3onSurface, 0.1) })[state] ?? c.m3outline;
    }
    function word(state: string): string { return I18n.tr(D.PART_TEXTS[state] ?? ""); }
    function speed(p: var): string { return p.rate > 0 ? Sys.formatBytes(p.rate) + "/s" : "–"; }
    function amount(p: var): string { return Sys.formatBytes(p.got) + (p.size >= 0 ? " / " + Sys.formatBytes(p.size) : ""); }

    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        StyledText {
            Layout.fillWidth: true
            size: "small"; wrapMode: Text.Wrap; color: Theme.colors.m3onSurfaceVariant
            text: !root.detail ? I18n.tr("Đang lấy thông tin các đoạn…")
                : !root.pieces.length ? I18n.tr("Chưa bắt đầu tải")
                : I18n.tr("%1 đoạn").arg(root.pieces.length) + (root.finished ? "  ·  " + I18n.tr("%1 đã xong").arg(root.finished) : "") + (root.detail.why ? "  ·  " + I18n.tr(D.ONE_LINE[root.detail.why] ?? "") : "")
        }
        IconButton {
            visible: root.look !== "grid" && root.finished > 0
            icon: "done_all"
            tooltip: root.withDone ? I18n.tr("Ẩn đoạn đã xong") : I18n.tr("Hiện cả đoạn đã xong")
            toggled: root.withDone
            onClicked: root.withDone = !root.withDone
        }
        Repeater {
            model: D.LOOKS
            IconButton {
                visible: root.pieces.length > 0
                required property string modelData
                icon: ({ map: "view_list", bars: "reorder", grid: "grid_view" })[modelData]
                tooltip: ({ map: I18n.tr("Bản đồ và bảng"), bars: I18n.tr("Mỗi đoạn một thanh"), grid: I18n.tr("Lưới ô") })[modelData]
                toggled: root.look === modelData
                onClicked: root.styled(modelData)
            }
        }
    }

    ClippingRectangle {
        id: map
        visible: root.look === "map" && root.pieces.length > 0 && root.job.size > 0
        Layout.fillWidth: true
        implicitHeight: 10
        radius: 5
        color: root.tint("left")
        readonly property var spans: visible ? D.spans(root.pieces, root.job.size) : []
        Repeater {
            model: map.spans.length
            Rectangle {
                required property int index
                readonly property var span: map.spans[index] ?? ({ x: 0, w: 0, state: "left" })
                x: map.width * span.x
                width: map.width * span.w
                height: map.height
                color: root.tint(span.state)
            }
        }
    }

    Item {
        id: grid
        visible: root.look === "grid" && root.pieces.length > 0 && root.job.size > 0
        Layout.fillWidth: true
        readonly property int step: 15
        readonly property int columns: Math.max(1, Math.floor((width + 3) / step))
        readonly property int lines: 5
        readonly property var cells: visible ? D.cells(root.pieces, root.job.size, columns * lines) : []
        readonly property int over: pointer.containsMouse ? Math.min(columns - 1, Math.floor(pointer.mouseX / step)) + columns * Math.min(lines - 1, Math.floor(pointer.mouseY / step)) : -1
        readonly property var overPiece: over >= 0 ? root.pieces[cells[over]?.part ?? -1] ?? null : null
        implicitHeight: lines * step - 3
        Repeater {
            model: grid.visible ? grid.columns * grid.lines : 0
            Rectangle {
                required property int index
                x: (index % grid.columns) * grid.step
                y: Math.floor(index / grid.columns) * grid.step
                width: 12; height: 12; radius: 3
                color: root.tint(grid.cells[index]?.state ?? "left")
                border.width: index === grid.over ? 1 : 0
                border.color: Theme.colors.m3onSurface
            }
        }
        MouseArea { id: pointer; anchors.fill: parent; hoverEnabled: true; acceptedButtons: Qt.NoButton }
    }
    StyledText {
        visible: grid.visible
        Layout.fillWidth: true
        size: "small"; elide: Text.ElideRight; color: Theme.colors.m3onSurfaceVariant
        readonly property var p: grid.overPiece
        text: p ? I18n.tr("Đoạn %1").arg(p.n) + "  ·  " + root.word(p.state) + "  ·  " + root.amount(p) + "  ·  " + root.speed(p)
            : I18n.tr("Mỗi ô khoảng %1. Rê chuột vào ô để xem đoạn và tốc độ.").arg(Sys.formatBytes(root.job.size / Math.max(1, grid.cells.length)))
    }

    Flow {
        visible: map.visible || grid.visible
        Layout.fillWidth: true
        spacing: Theme.spacing.normal
        Repeater {
            model: ["done", root.job.state === "paused" ? "paused" : "run", "slow", "left"].filter(s => s !== "slow" || root.pieces.some(p => p.state === "slow"))
            Row {
                required property string modelData
                spacing: 6
                Rectangle { anchors.verticalCenter: parent.verticalCenter; width: 8; height: 8; radius: 4; color: root.tint(parent.modelData) }
                StyledText { size: "small"; color: Theme.colors.m3onSurfaceVariant; text: parent.modelData === "left" ? I18n.tr("Chưa tải") : root.word(parent.modelData) }
            }
        }
    }

    RowLayout {
        visible: root.look === "map" && root.rows.length > 0
        Layout.fillWidth: true
        Layout.rightMargin: table.interactive ? 14 : 0
        spacing: Theme.spacing.small
        Repeater {
            model: [I18n.tr("Đoạn"), I18n.tr("Trạng thái"), I18n.tr("Vị trí trong tệp"), I18n.tr("Đã tải"), I18n.tr("Tốc độ")]
            StyledText {
                required property int index
                required property string modelData
                Layout.fillWidth: index > 0
                Layout.preferredWidth: index === 0 ? 44 : 100
                horizontalAlignment: index === 4 ? Text.AlignRight : Text.AlignLeft
                size: "small"; elide: Text.ElideRight; color: Theme.colors.m3outline; text: modelData
            }
        }
    }
    ListView {
        id: table
        visible: root.look !== "grid" && root.rows.length > 0
        Layout.fillWidth: true
        implicitHeight: root.shownRows * root.rowHeight
        clip: true
        interactive: root.rows.length > root.shownRows
        boundsBehavior: Flickable.StopAtBounds
        ScrollBar.vertical: ScrollBar { visible: table.interactive; policy: ScrollBar.AlwaysOn; contentItem: Rectangle { implicitWidth: 4; radius: 2; color: Qt.alpha(Theme.colors.m3onSurface, 0.35) } background: null }
        model: root.rows.length
        delegate: Item {
            id: line
            required property int index
            readonly property var p: root.rows[index] ?? ({ n: 0, from: 0, to: 0, got: 0, size: 0, rate: 0, state: "idle" })
            width: table.width - (table.interactive ? 14 : 0)
            height: root.rowHeight
            RowLayout {
                visible: root.look === "map"
                anchors.fill: parent
                spacing: Theme.spacing.small
                StyledText { Layout.preferredWidth: 44; size: "small"; text: line.p.n; color: Theme.colors.m3onSurfaceVariant }
                Row {
                    Layout.fillWidth: true; Layout.preferredWidth: 100
                    spacing: 6
                    Rectangle { anchors.verticalCenter: parent.verticalCenter; width: 8; height: 8; radius: 4; color: root.tint(line.p.state) }
                    StyledText { width: parent.width - 14; size: "small"; elide: Text.ElideRight; text: root.word(line.p.state) }
                }
                StyledText { Layout.fillWidth: true; Layout.preferredWidth: 100; size: "small"; elide: Text.ElideRight; color: Theme.colors.m3onSurfaceVariant; text: Sys.formatBytes(line.p.from) + (line.p.to >= 0 ? " – " + Sys.formatBytes(line.p.to) : "") }
                StyledText { Layout.fillWidth: true; Layout.preferredWidth: 100; size: "small"; elide: Text.ElideRight; text: root.amount(line.p) }
                StyledText { Layout.fillWidth: true; Layout.preferredWidth: 100; size: "small"; horizontalAlignment: Text.AlignRight; text: root.speed(line.p) }
            }
            ColumnLayout {
                visible: root.look === "bars"
                anchors { fill: parent; bottomMargin: 6 }
                spacing: 2
                RowLayout {
                    Layout.fillWidth: true
                    StyledText { Layout.preferredWidth: 28; size: "small"; text: line.p.n; color: Theme.colors.m3onSurfaceVariant }
                    StyledText { Layout.fillWidth: true; size: "small"; elide: Text.ElideRight; text: root.word(line.p.state) }
                    StyledText { size: "small"; color: Theme.colors.m3onSurfaceVariant; text: root.amount(line.p) + (line.p.rate > 0 ? "  ·  " + root.speed(line.p) : "") }
                }
                Rectangle {
                    Layout.fillWidth: true
                    implicitHeight: 6; radius: 3; color: root.tint("left")
                    Rectangle { width: line.p.size > 0 ? parent.width * Math.min(1, line.p.got / line.p.size) : 0; height: parent.height; radius: 3; color: line.p.state === "run" || line.p.state === "new" ? Theme.colors.m3primary : root.tint(line.p.state) }
                }
            }
        }
    }
}
