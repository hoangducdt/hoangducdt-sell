import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Widgets
import qs.theme
import qs.services
import qs.components
import "../../lib/shortcuts.js" as Sc

// 6.109: a grid of shortcut tiles (lib/shortcuts.js): an app (its icon and name; launched like the
// launcher does), a link or a folder (xdg-open), a command (sh -c, from home). The "items" option holds
// one tile per line.
Item {
    id: root
    required property Item body
    readonly property var tiles: Sc.parse(body.op("items") ?? "", Paths.home).map(t => {
        if (t.kind !== "app") return t;
        const e = Apps.byId(t.target) ?? Apps.byId(t.target + ".desktop") ?? Apps.lookup(t.target);
        return Object.assign({}, t, { entry: e, label: t.label || (e ? e.name : t.target) });
    })
    readonly property int cols: Math.max(1, Math.min(8, Number(body.op("columns") ?? 4)))
    readonly property bool labels: body.op("labels") !== false
    readonly property real cell: Math.min(width / cols, height / Math.max(1, Math.ceil(tiles.length / cols)))
    readonly property real k: cell / 90

    function run(t: var): void {
        Sounds.play("tick");
        if (t.kind === "app") { if (t.entry) Apps.launch(t.entry); return; }
        const a = Sc.argv(t);
        if (a) Quickshell.execDetached({ command: a, workingDirectory: Paths.home });
    }

    StyledText {
        anchors.centerIn: parent
        visible: root.tiles.length === 0
        width: parent.width - 16
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        size: "small"
        color: root.body.pal.m3onSurfaceVariant
        text: I18n.tr("Thêm ô trong chế độ chỉnh widget")
    }
    Grid {
        anchors.centerIn: parent
        columns: root.cols
        Repeater {
            model: root.tiles
            Item {
                id: tile
                required property var modelData
                width: root.cell; height: root.cell
                StateLayer {
                    anchors.margins: 4 * root.k
                    radius: Theme.rounding.large
                    color: root.body.pal.m3primary
                    disabled: tile.modelData.kind === "app" && !tile.modelData.entry
                    onActivated: root.run(tile.modelData)
                }
                ColumnLayout {
                    anchors.centerIn: parent
                    width: parent.width - 8 * root.k
                    spacing: 2 * root.k
                    IconImage {
                        Layout.alignment: Qt.AlignHCenter
                        visible: !!tile.modelData.entry
                        implicitSize: Math.round((root.labels ? 40 : 52) * root.k)
                        source: tile.modelData.entry ? Icons.path(tile.modelData.entry.icon, "application-x-executable") : ""
                    }
                    MaterialIcon {
                        Layout.alignment: Qt.AlignHCenter
                        visible: !tile.modelData.entry
                        icon: tile.modelData.kind === "app" ? "help" : tile.modelData.icon
                        fill: 1
                        font.pixelSize: (root.labels ? 36 : 48) * root.k
                        color: root.body.pal.m3primary
                    }
                    StyledText {
                        Layout.fillWidth: true
                        visible: root.labels
                        horizontalAlignment: Text.AlignHCenter
                        elide: Text.ElideRight
                        text: tile.modelData.label
                        font.pixelSize: Math.max(9, 12 * root.k)
                        color: root.body.pal.m3onSurface
                    }
                }
            }
        }
    }
}
