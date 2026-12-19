import QtQuick
import Quickshell
import qs.theme
import qs.services
import "../lib/barinfo.js" as BI

// 6.155.2: a bar chip's hover info — the same drawer out of the bar as the tray's (modules/bar/
// BarInfoDrawer.qml draws it), in place of a floating tooltip. Drop-in for Tooltip (target, hovered,
// text: its first line becomes the title); for more: icon, title, rows ({ label, value, progress,
// level, note }), hint (what the clicks do), actions ({ icon, label }) → triggered(index).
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
    // rows marked list go in a box this many rows tall (0: with the others) — a list that grows and
    // shrinks does not move what is below it
    property int listSlots: 0
    property int delay: 350
    signal triggered(int index)
    // the card's title and hint do what a click on the chip does (people click the card's "Click: …"
    // line, not only the chip): set openable, handle opened()
    property bool openable: false
    signal opened()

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
            // another chip's drawer is out: switch at once, else after a short wait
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
