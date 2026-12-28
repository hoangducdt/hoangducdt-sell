import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/editcmds.js" as C

StyledRect {
    id: root

    property var items: []
    property var state2: () => ({})
    property int row: -1
    property real limit: 600
    signal hovered(int index, real y)
    signal chosen(int index)

    function rowY(i: int): real { let y = -flick.contentY; for (let n = 0; n < i && n < items.length; n++) y += items[n].id || items[n].items ? 28 : 9; return y; }

    width: 330
    height: Math.min(limit, col.implicitHeight + 12)
    radius: Theme.rounding.normal
    color: Theme.colors.m3surfaceContainerHigh
    border { width: 1; color: Theme.colors.m3outlineVariant }
    onRowChanged: if (row >= 0) { const y = rowY(row) + flick.contentY; if (y < flick.contentY) flick.contentY = y; else if (y + 28 > flick.contentY + flick.height) flick.contentY = y + 28 - flick.height; }

    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons }
    Flickable {
        id: flick
        anchors { fill: parent; margins: 6 }
        contentHeight: col.implicitHeight
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        Column {
            id: col
            width: parent.width
            Repeater {
                model: root.items
                Item {
                    id: item
                    required property var modelData
                    required property int index
                    readonly property bool real: !!modelData.id || !!modelData.items
                    readonly property var command: modelData.id ? C.COMMANDS.find(c => c.id === modelData.id) : null
                    readonly property var facts: command ? root.state2(command.id) : ({})
                    width: col.width
                    height: real ? 28 : 9
                    Rectangle { visible: !item.real; anchors.centerIn: parent; width: parent.width - 12; height: 1; color: Theme.colors.m3outlineVariant }
                    Rectangle { visible: item.real && item.index === root.row; anchors.fill: parent; radius: 5; color: Qt.alpha(Theme.colors.m3primary, item.facts.dim ? 0.06 : 0.18) }
                    MaterialIcon { visible: !!item.facts.check; anchors { left: parent.left; leftMargin: 6; verticalCenter: parent.verticalCenter } icon: "check"; font.pixelSize: 15; color: Theme.colors.m3primary }
                    Rectangle { visible: !!item.facts.color; anchors { left: parent.left; leftMargin: 7; verticalCenter: parent.verticalCenter } width: 12; height: 12; radius: 6; color: item.facts.color || "transparent" }
                    StyledText {
                        visible: item.real
                        anchors { left: parent.left; leftMargin: 26; right: side.left; rightMargin: 8; verticalCenter: parent.verticalCenter }
                        text: item.command ? I18n.tr(item.command.name) : item.modelData.sub ? I18n.tr(item.modelData.sub) : ""
                        elide: Text.ElideRight
                        marquee: false
                        color: item.facts.dim ? Theme.colors.m3outline : Theme.colors.m3onSurface
                    }
                    StyledText { id: side; anchors { right: parent.right; rightMargin: 8; verticalCenter: parent.verticalCenter } text: item.modelData.items ? "›" : item.command ? C.keyName(item.command) : ""; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                    MouseArea { anchors.fill: parent; enabled: item.real; hoverEnabled: true; onEntered: root.hovered(item.index, item.y); onClicked: root.chosen(item.index) }
                }
            }
        }
    }
}
