import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/filebrowser.js" as FB
import "../../../lib/localsend.js" as LS

Item {
    id: root

    property var entries: []
    property var thumbs: ({})
    property bool grid: true
    property var special: ({})
    property alias currentIndex: gridView.currentIndex
    readonly property Item view: grid ? gridView : listView
    signal opened(var entry, bool newTab)

    function open(i: int, newTab: bool): void { if (i >= 0 && i < entries.length) opened(entries[i], newTab); }
    function thumbOf(e: var): string { const f = thumbs[e.p]; return f ? FB.uri(f) : ""; }
    function dateOf(ms: real): string { return ms > 0 ? Qt.formatDateTime(new Date(ms), "dd/MM/yyyy HH:mm") : ""; }

    GridView {
        id: gridView
        visible: root.grid
        anchors { fill: parent; margins: Theme.spacing.small }
        model: root.entries
        cellWidth: 112
        cellHeight: 128
        clip: true
        focus: root.grid
        keyNavigationEnabled: true
        boundsBehavior: Flickable.StopAtBounds
        cacheBuffer: 400
        Keys.onReturnPressed: root.open(currentIndex, false)
        Keys.onEnterPressed: root.open(currentIndex, false)
        delegate: Item {
            id: cell
            required property var modelData
            required property int index
            width: gridView.cellWidth
            height: gridView.cellHeight
            StyledRect {
                anchors { fill: parent; margins: 3 }
                radius: Theme.rounding.small
                color: cell.index === gridView.currentIndex ? Theme.colors.m3secondaryContainer : "transparent"
                Item {
                    id: pic
                    anchors { top: parent.top; topMargin: Theme.spacing.small; horizontalCenter: parent.horizontalCenter }
                    width: 72; height: 72
                    SysIcon {
                        anchors.centerIn: parent
                        visible: thumb.status !== Image.Ready
                        size: 64
                        names: FB.iconNames(cell.modelData, root.special)
                        fallback: FB.icon(cell.modelData)
                    }
                    Image {
                        id: thumb
                        anchors.fill: parent
                        source: root.thumbOf(cell.modelData)
                        sourceSize: Qt.size(144, 144)
                        fillMode: Image.PreserveAspectFit
                        asynchronous: true
                        cache: false
                    }
                    MaterialIcon { anchors { left: parent.left; bottom: parent.bottom } icon: "shortcut"; font.pixelSize: 18; color: Theme.colors.m3onSurface; visible: !!cell.modelData.l && thumb.status !== Image.Ready }
                }
                StyledText {
                    anchors { top: pic.bottom; topMargin: Theme.spacing.small; left: parent.left; right: parent.right; leftMargin: 4; rightMargin: 4 }
                    text: cell.modelData.n
                    horizontalAlignment: Text.AlignHCenter
                    wrapMode: Text.Wrap
                    maximumLineCount: 2
                    elide: Text.ElideRight
                    marquee: false
                    size: "small"
                    opacity: cell.modelData.h ? 0.6 : 1
                }
                StateLayer {
                    onActivated: m => { gridView.currentIndex = cell.index; gridView.forceActiveFocus(); if (m.button === Qt.MiddleButton && cell.modelData.d) root.open(cell.index, true); }
                    onDoubleClicked: m => { if (m.button === Qt.LeftButton) root.open(cell.index, false); }
                }
            }
        }
    }

    ListView {
        id: listView
        visible: !root.grid
        anchors { fill: parent; margins: Theme.spacing.small }
        model: root.entries
        currentIndex: gridView.currentIndex
        onCurrentIndexChanged: gridView.currentIndex = currentIndex
        clip: true
        focus: !root.grid
        keyNavigationEnabled: true
        boundsBehavior: Flickable.StopAtBounds
        Keys.onReturnPressed: root.open(currentIndex, false)
        Keys.onEnterPressed: root.open(currentIndex, false)
        header: Row {
            height: 32
            spacing: Theme.spacing.normal
            leftPadding: Theme.padding.normal + 28
            StyledText { width: listView.width * 0.5; text: I18n.tr("Tên"); size: "small"; color: Theme.colors.m3onSurfaceVariant; anchors.verticalCenter: parent.verticalCenter }
            StyledText { width: 150; text: I18n.tr("Ngày sửa"); size: "small"; color: Theme.colors.m3onSurfaceVariant; anchors.verticalCenter: parent.verticalCenter }
            StyledText { width: 90; text: I18n.tr("Kích thước"); size: "small"; horizontalAlignment: Text.AlignRight; color: Theme.colors.m3onSurfaceVariant; anchors.verticalCenter: parent.verticalCenter }
        }
        delegate: StyledRect {
            id: line
            required property var modelData
            required property int index
            width: listView.width
            height: 32
            radius: Theme.rounding.small
            color: index === listView.currentIndex ? Theme.colors.m3secondaryContainer : "transparent"
            Row {
                anchors { fill: parent; leftMargin: Theme.padding.normal }
                spacing: Theme.spacing.normal
                SysIcon { anchors.verticalCenter: parent.verticalCenter; size: 20; names: FB.iconNames(line.modelData, root.special); fallback: FB.icon(line.modelData) }
                StyledText { anchors.verticalCenter: parent.verticalCenter; width: listView.width * 0.5; text: line.modelData.n; elide: Text.ElideRight; marquee: false; opacity: line.modelData.h ? 0.6 : 1 }
                StyledText { anchors.verticalCenter: parent.verticalCenter; width: 150; text: root.dateOf(line.modelData.t); color: Theme.colors.m3onSurfaceVariant; marquee: false }
                StyledText { anchors.verticalCenter: parent.verticalCenter; width: 90; horizontalAlignment: Text.AlignRight; text: line.modelData.d ? "" : LS.sizeText(line.modelData.s); color: Theme.colors.m3onSurfaceVariant; marquee: false }
            }
            StateLayer {
                onActivated: m => { listView.currentIndex = line.index; listView.forceActiveFocus(); if (m.button === Qt.MiddleButton && line.modelData.d) root.open(line.index, true); }
                onDoubleClicked: m => { if (m.button === Qt.LeftButton) root.open(line.index, false); }
            }
        }
    }
}
