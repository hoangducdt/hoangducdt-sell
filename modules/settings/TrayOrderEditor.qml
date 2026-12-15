import QtQuick
import QtQuick.Layouts
import Quickshell.Services.SystemTray
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/traytip.js" as TT

// 6.19: the tray icons now running — their order on the bar (arrows) and whether each shows there or
// waits behind the "…" button (switch). Saved by id in bar.tray.order / bar.tray.hidden.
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
    Repeater {
        model: root.rows
        RowLayout {
            id: row
            required property var modelData
            required property int index
            Layout.fillWidth: true
            spacing: Theme.spacing.small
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
    }
}
