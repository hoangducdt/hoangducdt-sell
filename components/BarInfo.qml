import QtQuick
import Quickshell
import qs.theme
import qs.services
import "../lib/barinfo.js" as BI

Item {
    id: root

    required property Item target
    property bool hovered: false
    property string text: ""
    property string title: ""
    property string icon: target?.icon ?? ""
    property var rows: []
    property string hint: ""
    property var actions: []
    property int listSlots: 0
    property int delay: 350
    signal triggered(int index)

    readonly property var parts: BI.split(text)
    readonly property string shownTitle: title !== "" ? title : parts.title
    readonly property string body: title !== "" ? text : parts.body
    readonly property var cleanRows: BI.rows(rows)
    readonly property bool hasContent: BI.hasContent(shownTitle, body, rows)
    readonly property bool current: ShellState.barInfo === root

    visible: false
    width: 0
    height: 0

    function show(): void {
        if (!target || !target.visible || !hasContent) return;
        const sn = QsWindow.window?.screen?.name ?? "";
        const p = target.mapToItem(null, target.width / 2, target.height / 2);
        ShellState.showBarInfo(root, Theme.barVerticalFor(sn) ? p.y : p.x, sn);
        ShellState.barInfoHovered = true;
    }
    onHoveredChanged: {
        if (hovered) {
            if (ShellState.barInfo !== null) show(); else wait.restart();
        } else {
            wait.stop();
            if (current) ShellState.barInfoHovered = false;
        }
    }
    onHasContentChanged: if (!hasContent) ShellState.hideBarInfo(root)
    Timer { id: wait; interval: root.delay; onTriggered: if (root.hovered) root.show() }
    Component.onDestruction: ShellState.hideBarInfo(root)
}
