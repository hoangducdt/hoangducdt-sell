import QtQuick

FocusScope {
    id: root

    property bool open: false
    property point at: Qt.point(0, 0)
    property var items: []
    property var state2: () => ({})
    property int sub: -1
    property int row: -1
    property int deep: -1
    signal picked(string id)
    signal closed()

    function show(list: var, x: real, y: real): void {
        items = list;
        sub = -1; row = -1; deep = -1;
        at = Qt.point(x, y);
        open = true;
        forceActiveFocus();
    }
    function hide(): void { if (!open) return; open = false; closed(); }
    function choose(entry: var, i: int): void {
        if (entry.items) { sub = i; deep = 0; return; }
        if (!entry.id || state2(entry.id).dim) return;
        hide();
        picked(entry.id);
    }
    function step(list: var, from: int, by: int): int {
        for (let n = 1; n <= list.length; n++) { const i = ((from + by * n) % list.length + list.length) % list.length; if (list[i].id || list[i].items) return i; }
        return from;
    }

    visible: open
    anchors.fill: parent
    z: 45
    Keys.onPressed: e => {
        e.accepted = true;
        const inside = sub >= 0 && deep >= 0, list = inside ? items[sub].items : items;
        if (e.key === Qt.Key_Escape) { if (inside) { sub = -1; deep = -1; } else hide(); }
        else if (e.key === Qt.Key_Down || e.key === Qt.Key_Up) { const to = step(list, inside ? deep : row < 0 && e.key === Qt.Key_Up ? 0 : row, e.key === Qt.Key_Down ? 1 : -1); if (inside) deep = to; else { row = to; sub = -1; } }
        else if (e.key === Qt.Key_Right) { if (!inside && row >= 0 && items[row].items) { sub = row; deep = 0; } }
        else if (e.key === Qt.Key_Left) { if (inside) { sub = -1; deep = -1; } }
        else if (e.key === Qt.Key_Return || e.key === Qt.Key_Enter) { if (inside) choose(list[deep], deep); else if (row >= 0) choose(items[row], row); }
    }

    MouseArea { anchors.fill: parent; acceptedButtons: Qt.AllButtons; onPressed: root.hide(); onWheel: e => e.accepted = true }
    EditMenuList {
        id: first
        x: Math.max(4, Math.min(root.at.x, root.width - width - 4))
        y: Math.max(4, Math.min(root.at.y, root.height - height - 4))
        limit: root.height - 8
        items: root.items
        state2: root.state2
        row: root.sub >= 0 ? root.sub : root.row
        onHovered: (i, y) => { root.row = i; root.sub = root.items[i].items ? i : -1; root.deep = -1; }
        onChosen: i => root.choose(root.items[i], i)
    }
    EditMenuList {
        visible: root.sub >= 0
        x: first.x + first.width + width + 2 > root.width ? Math.max(4, first.x - width - 2) : first.x + first.width + 2
        y: Math.max(4, Math.min(first.y + first.rowY(root.sub), root.height - height - 4))
        limit: root.height - 8
        items: root.sub >= 0 ? root.items[root.sub].items : []
        state2: root.state2
        row: root.deep
        onHovered: i => root.deep = i
        onChosen: i => root.choose(items[i], i)
    }
}
