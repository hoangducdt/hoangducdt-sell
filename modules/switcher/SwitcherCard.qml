import QtQuick
import QtQuick.Layouts
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components

StyledRect {
    id: cell
    required property var modelData
    required property int index
    property bool sel: false
    property string iconSource: ""
    property bool compact: false
    signal chosen(int index)
    readonly property var shot: compact ? null : (ShellState.winShots[modelData.id] ?? null)
    readonly property bool pictured: !!shot || own.taken

    radius: compact ? Theme.rounding.normal : Theme.rounding.large
    color: sel ? Qt.alpha(Theme.colors.m3primary, 0.2) : (compact ? "transparent" : Theme.colors.m3surfaceContainerHigh)
    border.width: sel ? 2 : 0
    border.color: Theme.colors.m3primary

    ColumnLayout {
        visible: !cell.compact
        anchors.fill: parent
        anchors.margins: Theme.padding.normal
        spacing: 6
        IconImage { visible: !cell.pictured; Layout.alignment: Qt.AlignHCenter; implicitSize: 56; source: cell.compact ? "" : cell.iconSource }
        Item {
            visible: cell.pictured
            Layout.fillWidth: true
            Layout.preferredHeight: 64
            Image {
                anchors.fill: parent
                visible: !own.taken
                source: cell.shot?.url ?? ""
                fillMode: Image.PreserveAspectFit
                cache: false
            }
            WindowShot { id: own; anchors.fill: parent; box: Qt.size(cell.width - Theme.padding.normal * 2, 64); win: cell.compact ? null : cell.modelData }
            IconImage { anchors.right: parent.right; anchors.bottom: parent.bottom; implicitSize: 24; source: cell.pictured ? cell.iconSource : "" }
        }
        StyledText { Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; text: cell.modelData.title ?? ""; size: "small"; elide: Text.ElideRight; maximumLineCount: 2; wrapMode: Text.Wrap }
        StyledText { Layout.fillWidth: true; horizontalAlignment: Text.AlignHCenter; text: cell.modelData.app_id ?? ""; size: "small"; color: Theme.colors.m3outline; elide: Text.ElideRight }
    }
    RowLayout {
        visible: cell.compact
        anchors.fill: parent
        anchors.leftMargin: Theme.padding.normal
        anchors.rightMargin: Theme.padding.normal
        spacing: Theme.spacing.normal
        IconImage { implicitSize: 28; source: cell.compact ? cell.iconSource : "" }
        StyledText { Layout.fillWidth: true; text: cell.modelData.title ?? ""; elide: Text.ElideRight; font.weight: cell.sel ? Font.DemiBold : Font.Normal }
        StyledText { text: cell.modelData.app_id ?? ""; size: "small"; color: Theme.colors.m3outline; elide: Text.ElideRight; Layout.maximumWidth: 160 }
    }
    MouseArea { anchors.fill: parent; onClicked: cell.chosen(cell.index) }
}
