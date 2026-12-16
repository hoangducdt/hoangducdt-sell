import QtQuick
import QtQuick.Layouts
import Qt.labs.folderlistmodel
import Quickshell
import Quickshell.Io
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../lib/folderview.js" as F

// 6.129.1: Folder View — the items of a folder (the Desktop folder by default) as a grid of icons; a click
// opens one (xdg-open; a .desktop file: its app). FolderListModel watches the folder: no polling.
Item {
    id: root
    required property Item body

    property string xdgDesktop: ""
    readonly property string folder: F.desktopFolder(body.op("folder") ?? "", xdgDesktop, Paths.home)
    readonly property int cols: Math.max(1, Math.min(10, Number(body.op("columns") ?? 5)))
    readonly property bool labels: body.op("labels") !== false
    readonly property real cell: width / cols
    readonly property real k: cell / 90

    Process {
        running: (root.body.op("folder") ?? "") === ""
        command: ["sh", "-c", "xdg-user-dir DESKTOP 2>/dev/null; true"]   // (not installed: ~/Desktop)
        stdout: StdioCollector { onStreamFinished: root.xdgDesktop = text }
    }

    // a .desktop file → the installed app of that id (with or without ".desktop"), else null
    function appOf(path: string): var {
        const id = F.appTarget(path);
        return id ? (Apps.byId(id) ?? Apps.byId(id.replace(/\.desktop$/, "")) ?? null) : null;
    }
    function open(path: string, kind: string): void {
        Sounds.play("tick");
        if (kind === "app") {
            const e = appOf(path);
            if (e) { Apps.launch(e); return; }
            Quickshell.execDetached(["gio", "launch", path]);
            return;
        }
        Quickshell.execDetached(["xdg-open", path]);
    }

    // 6.129.2: dropped files / folders / app entries are copied in (never over a name), web links become
    // .desktop Link files (lib/folderview.js dropPlan); FolderListModel shows them as they land
    function dropIn(items: var): bool {
        const plan = F.dropPlan(items, root.folder);
        if (plan.copy.length) Quickshell.execDetached(["sh", "-c", F.COPY_SH, "sh", root.folder].concat(plan.copy));
        for (const l of plan.links) {
            const f = F.linkFile(l);
            Quickshell.execDetached(["sh", "-c", 'printf "%s" "$3" | { ' + F.WRITE_SH + '; }', "sh", root.folder, f.name, f.text]);
        }
        return plan.copy.length + plan.links.length > 0;
    }
    DropArea {
        id: drop
        anchors.fill: parent
        onEntered: d => { if (d.hasUrls || d.hasText) d.accept(Qt.CopyAction); }
        onDropped: d => {
            const items = d.hasUrls ? Array.prototype.map.call(d.urls, u => String(u)) : (d.text ?? "");
            if (root.dropIn(items)) { Sounds.play("tick"); d.accept(Qt.CopyAction); }
        }
    }
    StyledRect {
        anchors.fill: parent
        visible: drop.containsDrag
        radius: Theme.rounding.large
        color: "transparent"
        border.width: 2
        border.color: root.body.pal.m3primary
    }

    FolderListModel {
        id: fm
        folder: "file://" + root.folder
        showDirsFirst: true
        showDotAndDotDot: false
        showHidden: root.body.op("hidden") === true
        sortField: ({ Name: FolderListModel.Name, Time: FolderListModel.Time, Type: FolderListModel.Type })[F.sortField(root.body.op("sort") ?? "name")]
        sortReversed: (root.body.op("sort") ?? "name") === "time"   // (newest first)
    }

    StyledText {
        anchors.centerIn: parent
        visible: fm.status === FolderListModel.Ready && fm.count === 0
        width: parent.width - 16
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        size: "small"
        color: root.body.pal.m3onSurfaceVariant
        text: I18n.tr("Thư mục trống: ") + root.folder
    }
    GridView {
        id: grid
        anchors.fill: parent
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        cellWidth: root.cell
        cellHeight: root.cell * (root.labels ? 1.15 : 1)
        model: fm
        delegate: Item {
            id: tile
            required property string fileName
            required property string filePath
            required property bool fileIsDir
            readonly property string kind: F.kindOf(fileName, fileIsDir)
            readonly property var app: kind === "app" ? root.appOf(filePath) : null
            readonly property int iconPx: Math.round((root.labels ? 44 : 56) * root.k)
            width: grid.cellWidth; height: grid.cellHeight
            // 6.129.2: dragged out, it carries its file (text/uri-list) to the app it is dropped on
            Drag.dragType: Drag.Automatic
            Drag.supportedActions: Qt.CopyAction
            Drag.mimeData: ({ "text/uri-list": F.uriOf(tile.filePath) + "\r\n" })
            Drag.active: dragOut.active
            DragHandler { id: dragOut; target: null }
            StateLayer {
                anchors.margins: 4 * root.k
                radius: Theme.rounding.large
                color: root.body.pal.m3primary
                onActivated: root.open(tile.filePath, tile.kind)
            }
            ColumnLayout {
                anchors.centerIn: parent
                width: parent.width - 8 * root.k
                spacing: 2 * root.k
                Item {
                    Layout.alignment: Qt.AlignHCenter
                    implicitWidth: tile.iconPx
                    implicitHeight: implicitWidth
                    // a picture: itself, small (decoded at its shown size, off the UI thread)
                    Image {
                        anchors.fill: parent
                        visible: tile.kind === "image" && status === Image.Ready
                        source: tile.kind === "image" ? "file://" + tile.filePath : ""
                        sourceSize.width: width * 2; sourceSize.height: height * 2
                        asynchronous: true
                        fillMode: Image.PreserveAspectCrop
                    }
                    IconImage {
                        anchors.centerIn: parent
                        implicitSize: tile.iconPx
                        visible: !!tile.app
                        source: tile.app ? Icons.path(tile.app.icon, "application-x-executable") : ""
                    }
                    MaterialIcon {
                        anchors.centerIn: parent
                        visible: !tile.app && !(tile.kind === "image")
                        icon: F.iconFor(tile.kind)
                        fill: 1
                        font.pixelSize: parent.width * 0.85
                        color: tile.kind === "folder" ? root.body.pal.m3primary : root.body.pal.m3secondary
                    }
                }
                StyledText {
                    Layout.fillWidth: true
                    visible: root.labels
                    horizontalAlignment: Text.AlignHCenter
                    elide: Text.ElideMiddle
                    text: tile.app ? tile.app.name : tile.fileName
                    font.pixelSize: Math.max(9, 12 * root.k)
                    color: root.body.pal.m3onSurface
                }
            }
        }
    }
}
