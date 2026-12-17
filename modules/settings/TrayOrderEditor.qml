import QtQuick
import QtQuick.Layouts
import Quickshell.Services.SystemTray
import qs.config
import qs.theme
import qs.services
import qs.components
import Quickshell.Widgets
import "../../lib/traytip.js" as TT

// 6.19: the tray icons now running — their order on the bar (arrows) and whether each shows there or
// waits behind the "…" button (switch). Saved by id in bar.tray.order / bar.tray.hidden. 6.19.1: an icon of
// your own per app (the button before the name: a Material symbol, an image file, or back to the app's).
ColumnLayout {
    id: root
    spacing: 2

    readonly property var cfg: Config.get("bar.tray", ({}))
    readonly property var all: SystemTray.items.values
    readonly property var ids: all.map(it => it.id)
    readonly property var arranged: TT.arrange(all.map(it => ({ id: it.id, passive: false })), cfg)
    readonly property var rows: arranged.shown.concat(arranged.hidden).map(i => all[i])
    readonly property var hidden: cfg.hidden ?? []
    function isHidden(id: string): bool { return hidden.some(h => String(h).toLowerCase() === id.toLowerCase()); }

    StyledText {
        visible: root.all.length === 0
        text: I18n.tr("Chưa có app nào trong khay — mở app rồi quay lại đây")
        size: "small"; color: Theme.colors.m3outline
    }
    readonly property var icons: cfg.icons ?? ({})
    function setIcon(id: string, value: string): void { Config.set("bar.tray.icons", TT.setIcon(root.icons, id, value)); }
    Repeater {
        model: root.rows
        ColumnLayout {
            id: entry
            required property var modelData
            required property int index
            Layout.fillWidth: true
            spacing: 2
            property bool picking: false
            readonly property var custom: TT.customIcon(root.icons, modelData.id)
            RowLayout {
                id: row
                readonly property var modelData: entry.modelData
                readonly property int index: entry.index
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                // the icon the bar draws for it; click → choose another
                StyledRect {
                    id: iconBtn
                    implicitWidth: 30; implicitHeight: 30; radius: Theme.rounding.full
                    color: entry.picking || iconMouse.containsMouse ? Theme.colors.m3secondaryContainer : "transparent"
                    IconImage {
                        visible: entry.custom?.kind !== "symbol"
                        anchors.centerIn: parent; implicitSize: 20
                        source: entry.custom?.kind === "file" ? entry.custom.url : Icons.source(TT.iconSource(row.modelData.icon))
                    }
                    MaterialIcon { visible: entry.custom?.kind === "symbol"; anchors.centerIn: parent; icon: entry.custom?.name ?? ""; color: Theme.colors.m3onSurface }
                    MouseArea { id: iconMouse; anchors.fill: parent; hoverEnabled: true; cursorShape: Qt.PointingHandCursor; onClicked: entry.picking = !entry.picking }
                    Tooltip { target: iconBtn; hovered: iconMouse.containsMouse; text: I18n.tr("Đổi icon trên bar") }
                }
                StyledText {
                    Layout.fillWidth: true
                    elide: Text.ElideRight
                    text: TT.info(row.modelData).title || row.modelData.id
                }
                IconButton { icon: "arrow_upward"; padding: 4; disabled: row.index === 0; onClicked: Config.set("bar.tray.order", TT.move(root.cfg.order ?? [], root.rows.map(r => r.id), row.modelData.id, -1)) }
                IconButton { icon: "arrow_downward"; padding: 4; disabled: row.index === root.rows.length - 1; onClicked: Config.set("bar.tray.order", TT.move(root.cfg.order ?? [], root.rows.map(r => r.id), row.modelData.id, 1)) }
                StyledSwitch {
                    checked: !root.isHidden(row.modelData.id)
                    onToggled: Config.set("bar.tray.hidden", checked ? root.hidden.filter(h => String(h).toLowerCase() !== row.modelData.id.toLowerCase()) : root.hidden.concat([row.modelData.id]))
                }
            }
            RowLayout {
                visible: entry.picking
                Layout.leftMargin: 36
                spacing: Theme.spacing.small
                Chip {
                    text: I18n.tr("Chọn ảnh"); icon: "image"
                    enabled: !FilePicker.busy
                    onClicked: FilePicker.pick({ start: Paths.home, filters: [I18n.tr("Ảnh") + " | *.png *.svg *.jpg *.jpeg *.webp *.ico *.xpm"] }, p => {
                        if (p && TT.customIcon({ x: p }, "x")) { root.setIcon(entry.modelData.id, p); entry.picking = false; }
                    })
                }
                Chip {
                    visible: entry.custom !== null
                    text: I18n.tr("Icon của app"); icon: "undo"
                    onClicked: { root.setIcon(entry.modelData.id, ""); entry.picking = false; }
                }
            }
            Loader {
                Layout.fillWidth: true
                Layout.leftMargin: 36
                active: entry.picking
                visible: active
                sourceComponent: IconPicker {
                    value: entry.custom?.kind === "symbol" ? entry.custom.name : ""
                    onPicked: n => { root.setIcon(entry.modelData.id, "symbol:" + n); entry.picking = false; }
                }
            }
        }
    }
}
