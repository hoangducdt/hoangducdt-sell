import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import ".."
import "../../../lib/audioports.js" as AP

ColumnLayout {
    id: root

    property var channels: []
    property bool unlocked: false
    signal toggled()
    signal applied(var pcts)
    signal dragStateChanged(bool active)

    visible: channels.length >= 1
    Layout.fillWidth: true
    spacing: 2

    SettingRow {
        visible: !root.unlocked
        icon: "volume_up"
        title: I18n.tr("Âm lượng")
        ValueSlider {
            from: 0
            to: 150
            suffix: "%"
            value: AP.loudestPct(root.channels)
            onDraggingChanged: root.dragStateChanged(dragging)
            onMoved: v => root.applied(AP.balanced(root.channels, Math.round(v)))
        }
    }

    SettingRow {
        visible: root.channels.length >= 2
        icon: "tune"
        title: I18n.tr("Cân bằng kênh")
        Chip {
            icon: root.unlocked ? "lock_open" : "lock"
            text: root.unlocked ? I18n.tr("Thu gọn") : I18n.tr("Mở khóa kênh")
            selected: root.unlocked
            onClicked: root.toggled()
        }
    }

    Repeater {
        model: root.unlocked ? root.channels : []
        SettingRow {
            required property var modelData
            required property int index
            icon: "graphic_eq"
            title: I18n.tr(modelData.label)
            ValueSlider {
                from: 0
                to: 150
                suffix: "%"
                value: modelData.pct
                onDraggingChanged: root.dragStateChanged(dragging)
                onMoved: v => {
                    const next = root.channels.map((c, i) => i === index ? Math.round(v) : c.pct);
                    root.applied(next);
                }
            }
        }
    }
}
