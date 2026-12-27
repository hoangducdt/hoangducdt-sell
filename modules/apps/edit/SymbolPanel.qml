import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/editlang.js" as L

Item {
    id: root

    required property var doc
    property int line: 0
    property var list: []
    readonly property int here: { let n = -1; for (let i = 0; i < list.length && list[i].l <= line; i++) n = i; return n; }
    signal chosen(int line)

    function refresh(): void { list = doc && !doc.hex ? L.symbols(doc.lang, doc.buf.lines, 2000) : []; }
    onDocChanged: refresh()
    onVisibleChanged: if (visible) refresh()
    Connections { target: root.doc; function onRevChanged(): void { if (root.visible) later.restart(); } }
    Timer { id: later; interval: 500; onTriggered: root.refresh() }

    StyledRect { anchors.fill: parent; radius: 0; color: Theme.colors.m3surfaceContainerLow }
    StyledText { anchors.centerIn: parent; visible: !root.list.length; width: parent.width - 24; horizontalAlignment: Text.AlignHCenter; wrapMode: Text.Wrap; marquee: false; text: I18n.tr("Không có hàm hay mục nào"); size: "small"; color: Theme.colors.m3outline }
    ListView {
        anchors { fill: parent; margins: Theme.padding.small }
        clip: true
        model: root.list
        currentIndex: root.here
        boundsBehavior: Flickable.StopAtBounds
        delegate: Rectangle {
            id: item
            required property var modelData
            required property int index
            width: ListView.view.width
            height: 26
            radius: 4
            color: index === root.here ? Qt.alpha(Theme.colors.m3primary, 0.18) : over.containsMouse ? Qt.alpha(Theme.colors.m3primary, 0.08) : "transparent"
            StyledText { anchors { left: parent.left; leftMargin: 8 + item.modelData.depth * 12; right: parent.right; rightMargin: 6; verticalCenter: parent.verticalCenter } text: item.modelData.name; size: "small"; elide: Text.ElideRight; marquee: false }
            MouseArea { id: over; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: root.chosen(item.modelData.l) }
        }
    }
}
