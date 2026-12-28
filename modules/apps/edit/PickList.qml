import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/editcmds.js" as C

FocusScope {
    id: root

    property bool open: false
    property string title: ""
    property bool free: false
    property bool stem: false
    property var items: []
    property var callback: null
    property int at: 0
    readonly property var shown: open && !free ? C.search(items, entry.text) : []

    function pick(name: string, list: var, cb: var): void { title = name; items = list; free = false; callback = cb; begin(""); }
    function ask(name: string, text: string, cb: var): void { title = name; items = []; free = true; callback = cb; begin(text); }
    function begin(text: string): void { entry.text = text; at = Math.max(0, items.findIndex(i => i.check)); open = true; entry.field.forceActiveFocus(); const dot = root.stem ? text.lastIndexOf(".") : -1; if (dot > 0) entry.field.select(0, dot); else entry.field.selectAll(); Qt.callLater(() => list.positionViewAtIndex(root.at, ListView.Center)); }
    function finish(value: var): void { const cb = callback; open = false; stem = false; callback = null; if (cb) cb(value); }

    visible: open
    anchors.fill: parent
    z: 40

    MouseArea { anchors.fill: parent; onClicked: root.finish(null) }
    StyledRect {
        anchors { horizontalCenter: parent.horizontalCenter; top: parent.top; topMargin: 56 }
        width: Math.min(560, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + Theme.padding.normal * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        border { width: 1; color: Theme.colors.m3outlineVariant }
        MouseArea { anchors.fill: parent }
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.normal }
            spacing: Theme.spacing.small
            EditField {
                id: entry
                width: parent.width
                placeholder: root.title
                icon: root.free ? "edit" : "search"
                onTextChanged: root.at = 0
                field.Keys.priority: Keys.BeforeItem
                field.Keys.onPressed: e => {
                    e.accepted = true;
                    if (e.key === Qt.Key_Escape) root.finish(null);
                    else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) root.finish(root.free ? entry.text : root.shown[root.at] ?? null);
                    else if (e.key === Qt.Key_Down) root.at = Math.min(root.shown.length - 1, root.at + 1);
                    else if (e.key === Qt.Key_Up) root.at = Math.max(0, root.at - 1);
                    else e.accepted = false;
                }
            }
            ListView {
                id: list
                width: parent.width
                height: Math.min(contentHeight, Math.max(120, root.height - 220))
                clip: true
                model: root.shown
                currentIndex: root.at
                boundsBehavior: Flickable.StopAtBounds
                delegate: Rectangle {
                    id: item
                    required property var modelData
                    required property int index
                    width: list.width
                    height: 34
                    radius: Theme.rounding.small
                    color: index === root.at ? Qt.alpha(Theme.colors.m3primary, 0.2) : "transparent"
                    StyledText { anchors { left: parent.left; leftMargin: Theme.padding.normal; right: hint.left; rightMargin: Theme.spacing.small; verticalCenter: parent.verticalCenter } text: (item.modelData.check ? "✓ " : "") + item.modelData.name; elide: Text.ElideRight; marquee: false }
                    StyledText { id: hint; anchors { right: parent.right; rightMargin: Theme.padding.normal; verticalCenter: parent.verticalCenter } text: item.modelData.hint ?? ""; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                    MouseArea { anchors.fill: parent; hoverEnabled: true; onPositionChanged: root.at = item.index; onClicked: root.finish(item.modelData) }
                }
            }
        }
    }
}
