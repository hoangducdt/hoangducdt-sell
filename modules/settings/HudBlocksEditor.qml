import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/gamehud.js" as H

// The Game HUD's blocks: the shown ones in order (◀ ▶ move, × hides), the hidden ones as chips to
// add back at the end. Writes gameHud.blocks.
ColumnLayout {
    id: root
    property var blocks: []
    signal edited(var list)
    spacing: Theme.spacing.small

    readonly property var names: ({ fps: I18n.tr("FPS"), frametime: I18n.tr("Đồ thị frametime"), gpu: "GPU", cpu: "CPU",
                                    ram: "RAM", vram: "VRAM", net: I18n.tr("Mạng (ping)"), game: I18n.tr("Tên game") })
    function moved(i: int, d: int): void {
        const l = blocks.slice(), j = i + d;
        if (j < 0 || j >= l.length) return;
        const t = l[i]; l[i] = l[j]; l[j] = t;
        edited(l);
    }

    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        Repeater {
            model: root.blocks
            StyledRect {
                id: chip
                required property string modelData
                required property int index
                implicitWidth: row.implicitWidth + Theme.padding.small * 2
                implicitHeight: row.implicitHeight + Theme.padding.small
                radius: Theme.rounding.full
                color: Theme.tint(Theme.colors.m3secondaryContainer)
                RowLayout {
                    id: row
                    anchors.centerIn: parent
                    spacing: 2
                    IconButton { icon: "chevron_left"; disabled: chip.index === 0; tooltip: I18n.tr("Lên trước"); onClicked: root.moved(chip.index, -1) }
                    StyledText { text: root.names[chip.modelData] ?? chip.modelData; color: Theme.colors.m3onSecondaryContainer }
                    IconButton { icon: "chevron_right"; disabled: chip.index === root.blocks.length - 1; tooltip: I18n.tr("Ra sau"); onClicked: root.moved(chip.index, 1) }
                    IconButton { icon: "close"; tooltip: I18n.tr("Ẩn"); onClicked: root.edited(root.blocks.filter(b => b !== chip.modelData)) }
                }
            }
        }
    }
    Flow {
        Layout.fillWidth: true
        spacing: Theme.spacing.small
        visible: H.BLOCKS.some(b => root.blocks.indexOf(b) < 0)
        Repeater {
            model: H.BLOCKS.filter(b => root.blocks.indexOf(b) < 0)
            Chip {
                required property string modelData
                text: root.names[modelData] ?? modelData
                icon: "add"
                onClicked: root.edited(root.blocks.concat([modelData]))
            }
        }
    }
}
