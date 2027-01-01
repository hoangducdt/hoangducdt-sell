import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../../lib/player.js" as P

StyledRect {
    id: root

    property var entries: []
    property int current: -1
    property bool mixed: false
    signal picked(int i)
    signal dropped(int i)
    signal moved(int from, int delta)
    signal added(var paths)
    signal adding
    signal addingFolder
    signal shuffling
    signal saving
    signal clearing

    radius: Theme.rounding.normal
    color: Theme.colors.m3surfaceContainer
    onVisibleChanged: if (visible) Qt.callLater(() => list.positionViewAtIndex(Math.max(0, current), ListView.Center))

    DropArea {
        anchors.fill: parent
        onDropped: d => { const p = P.dropped(d.urls); if (p.length) { root.added(p); d.accept(Qt.CopyAction); } }
    }
    ColumnLayout {
        anchors { fill: parent; margins: Theme.padding.small }
        spacing: Theme.spacing.small
        StyledText {
            Layout.fillWidth: true
            Layout.leftMargin: Theme.padding.normal
            Layout.topMargin: Theme.padding.small
            text: I18n.tr("Danh sách phát") + " · " + root.entries.length
            size: "small"
            color: Theme.colors.m3onSurfaceVariant
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: 2
            IconButton { icon: "add"; tooltip: I18n.tr("Thêm tệp"); onClicked: root.adding() }
            IconButton { icon: "create_new_folder"; tooltip: I18n.tr("Thêm cả thư mục"); onClicked: root.addingFolder() }
            IconButton { icon: "shuffle"; toggled: root.mixed; disabled: root.entries.length < 2; tooltip: root.mixed ? I18n.tr("Về thứ tự cũ") : I18n.tr("Xáo trộn danh sách"); onClicked: root.shuffling() }
            IconButton { icon: "save"; disabled: root.entries.length < 1; tooltip: I18n.tr("Lưu danh sách phát"); onClicked: root.saving() }
            Item { Layout.fillWidth: true }
            IconButton { icon: "clear_all"; disabled: root.entries.length < 2; tooltip: I18n.tr("Bỏ hết, giữ bài đang phát"); onClicked: root.clearing() }
        }
        ListView {
            id: list
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            model: ScriptModel { objectProp: "id"; values: root.entries }
            boundsBehavior: Flickable.StopAtBounds
            delegate: StyledRect {
                id: row
                required property var modelData
                required property int index
                readonly property bool now: index === root.current
                width: list.width
                height: 36
                radius: Theme.rounding.small
                color: now ? Theme.tint(Theme.colors.m3secondaryContainer) : "transparent"
                StateLayer { onActivated: root.picked(row.index) }
                HoverHandler { id: over }
                RowLayout {
                    anchors { fill: parent; leftMargin: Theme.padding.normal }
                    spacing: 0
                    StyledText {
                        Layout.fillWidth: true
                        text: row.modelData.title || row.modelData.path.split("/").pop()
                        elide: Text.ElideMiddle
                        color: row.now ? Theme.colors.m3onSecondaryContainer : Theme.colors.m3onSurface
                    }
                    IconButton { opacity: over.hovered ? (disabled ? 0.4 : 1) : 0.35; padding: 4; iconSize: 18; icon: "arrow_upward"; disabled: row.index === 0; tooltip: I18n.tr("Lên trên"); onClicked: root.moved(row.index, -1) }
                    IconButton { opacity: over.hovered ? (disabled ? 0.4 : 1) : 0.35; padding: 4; iconSize: 18; icon: "arrow_downward"; disabled: row.index === root.entries.length - 1; tooltip: I18n.tr("Xuống dưới"); onClicked: root.moved(row.index, 1) }
                    IconButton { opacity: over.hovered ? (disabled ? 0.4 : 1) : 0.35; padding: 4; iconSize: 18; icon: "close"; tooltip: I18n.tr("Bỏ khỏi danh sách"); onClicked: root.dropped(row.index) }
                }
            }
        }
    }
}
