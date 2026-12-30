import QtQuick
import "../../../lib/filebrowser.js" as FB

MouseArea {
    id: root

    required property Flickable view
    property real cellW: 48
    property real cellH: 32
    property bool add: false
    property bool boxing: false
    property point from: Qt.point(0, 0)
    property point to: Qt.point(0, 0)
    property point pointer: Qt.point(0, 0)
    signal boxed(var indices, bool add)
    signal started(bool add)
    signal cleared

    readonly property rect box: Qt.rect(Math.min(from.x, to.x), Math.min(from.y, to.y), Math.abs(to.x - from.x), Math.abs(to.y - from.y))

    parent: view.contentItem
    readonly property real inset: view.headerItem && view.headerPositioning === ListView.OverlayHeader ? view.headerItem.height : 0
    x: view.contentX
    y: view.contentY + inset
    z: -1
    width: view.width
    height: Math.max(0, view.height - inset)
    preventStealing: true
    acceptedButtons: Qt.LeftButton

    function content(m: var): point { return Qt.point(m.x + x, m.y + y); }
    function update(): void {
        const seen = {};
        const out = [];
        for (const p of FB.boxPoints({ x: box.x, y: box.y, w: box.width, h: box.height }, cellW, cellH)) {
            const i = view.indexAt(p.x, p.y);
            if (i >= 0 && !seen[i]) { seen[i] = true; out.push(i); }
        }
        boxed(out, add);
    }
    function edge(v: real, size: real): int { return v < 24 ? -1 : v > size - 24 ? 1 : 0; }

    onPressed: m => {
        view.forceActiveFocus();
        add = (m.modifiers & Qt.ControlModifier) !== 0;
        from = to = content(m);
        boxing = false;
    }
    onPositionChanged: m => {
        if (!pressed) return;
        to = content(m);
        pointer = mapToItem(view, m.x, m.y);
        if (!boxing && Math.abs(to.x - from.x) + Math.abs(to.y - from.y) > 6) { boxing = true; started(add); }
        if (boxing) update();
    }
    onReleased: { if (!boxing && !add) cleared(); boxing = false; }
    onCanceled: boxing = false

    Timer {
        interval: 30
        repeat: true
        running: root.boxing && (root.edge(root.pointer.y, root.view.height) !== 0 || root.edge(root.pointer.x, root.view.width) !== 0)
        onTriggered: {
            const v = root.view;
            const dy = root.edge(root.pointer.y, v.height) * 18, dx = root.edge(root.pointer.x, v.width) * 18;
            const y0 = v.contentY, x0 = v.contentX;
            v.contentY = Math.max(v.originY, Math.min(v.contentY + dy, v.originY + v.contentHeight - v.height));
            v.contentX = Math.max(v.originX, Math.min(v.contentX + dx, v.originX + v.contentWidth - v.width));
            if (v.contentY === y0 && v.contentX === x0) return;
            root.to = Qt.point(root.to.x + v.contentX - x0, root.to.y + v.contentY - y0);
            root.update();
        }
    }
}
