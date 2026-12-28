import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/editor.js" as E

Item {
    id: root

    property string folder: ""
    property string shownFile: ""
    required property string io
    property var opened: ({})
    property var known: ({})
    readonly property var list: { const out = []; if (folder) walk(folder, 0, out); return out; }
    signal chosen(string path)
    signal choosing()

    function walk(dir: string, depth: int, out: var): void {
        for (const e of known[dir] ?? []) {
            const path = (dir === "/" ? "" : dir) + "/" + e.name;
            out.push({ path, name: e.name, folder: e.folder, depth, open: !!opened[path] });
            if (e.folder && opened[path] && out.length < 20000) walk(path, depth + 1, out);
        }
    }
    function load(dir: string): void { job.go([io, "names", dir], null, (code, out) => { const k = Object.assign({}, root.known); k[dir] = code === 0 ? E.entries(out) : []; root.known = k; }); }
    function toggle(path: string): void { const o = Object.assign({}, opened); if (o[path]) delete o[path]; else { o[path] = true; load(path); } opened = o; }
    function refresh(): void { if (!visible || !folder) return; load(folder); for (const p in opened) load(p); }
    onFolderChanged: { opened = {}; known = {}; refresh(); }
    onVisibleChanged: refresh()

    EditJob { id: job }
    StyledRect { anchors.fill: parent; radius: 0; color: Theme.colors.m3surfaceContainerLow }
    Row {
        id: head
        anchors { left: parent.left; right: parent.right; top: parent.top; leftMargin: Theme.padding.normal }
        height: 34
        StyledText { width: parent.width - 68; anchors.verticalCenter: parent.verticalCenter; text: root.folder.split("/").pop() || "/"; font.weight: Font.Medium; elide: Text.ElideRight; marquee: false }
        IconButton { icon: "refresh"; iconSize: 16; tooltip: I18n.tr("Nạp lại"); onClicked: root.refresh() }
        IconButton { icon: "folder_open"; iconSize: 16; tooltip: I18n.tr("Chọn thư mục"); onClicked: root.choosing() }
    }
    StyledText { anchors.centerIn: parent; visible: !root.list.length; text: root.folder ? I18n.tr("Thư mục trống") : I18n.tr("Chọn thư mục"); size: "small"; color: Theme.colors.m3outline }
    ListView {
        anchors { left: parent.left; right: parent.right; top: head.bottom; bottom: parent.bottom; margins: Theme.padding.small }
        clip: true
        model: root.list
        boundsBehavior: Flickable.StopAtBounds
        delegate: Rectangle {
            id: item
            required property var modelData
            width: ListView.view.width
            height: 26
            radius: 4
            color: modelData.path === root.shownFile ? Qt.alpha(Theme.colors.m3primary, 0.18) : over.containsMouse ? Qt.alpha(Theme.colors.m3primary, 0.08) : "transparent"
            MaterialIcon { id: sign; x: 4 + item.modelData.depth * 14; anchors.verticalCenter: parent.verticalCenter; icon: item.modelData.folder ? item.modelData.open ? "folder_open" : "folder" : "description"; font.pixelSize: 16; color: item.modelData.folder ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant }
            StyledText { anchors { left: sign.right; leftMargin: 6; right: parent.right; rightMargin: 4; verticalCenter: parent.verticalCenter } text: item.modelData.name; size: "small"; elide: Text.ElideRight; marquee: false }
            MouseArea { id: over; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: item.modelData.folder ? root.toggle(item.modelData.path) : root.chosen(item.modelData.path) }
        }
    }
}
