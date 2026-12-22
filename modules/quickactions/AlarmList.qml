import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.config
import qs.components
import "../../lib/datefmt.js" as D

ColumnLayout {
    id: root
    spacing: Theme.spacing.small

    readonly property var names: (D.NAMES[I18n.lang] || D.NAMES.en).ddd
    readonly property var order: D.weekOrder(Config.get("calendar.firstDay", 1))
    property var days: []
    function pad(n: int): string { return (n < 10 ? "0" : "") + n; }
    function daysText(d: var): string {
        return d.length === 0 ? I18n.tr("Một lần") : d.length === 7 ? I18n.tr("Mỗi ngày") : order.filter(i => d.indexOf(i) >= 0).map(i => names[i]).join(" ");
    }

    StyledText { text: I18n.tr("Báo thức"); font.weight: Font.DemiBold }
    Repeater {
        model: Alarms.list
        RowLayout {
            required property var modelData
            Layout.fillWidth: true
            spacing: Theme.spacing.small
            StyledText { text: modelData.time; size: "large"; color: modelData.on ? Theme.colors.m3onSurface : Theme.colors.m3outline }
            StyledText {
                Layout.fillWidth: true
                elide: Text.ElideRight
                text: (modelData.label ? modelData.label + " · " : "") + root.daysText(modelData.days)
                color: Theme.colors.m3onSurfaceVariant
                size: "small"
            }
            StyledSwitch { checked: modelData.on; onToggled: Alarms.setOn(modelData.id, checked) }
            IconButton { icon: "delete"; padding: 4; tooltip: I18n.tr("Xoá"); onClicked: Alarms.remove(modelData.id) }
        }
    }
    Flow {
        Layout.alignment: Qt.AlignHCenter
        spacing: 4
        Repeater {
            model: root.order
            Chip {
                required property int modelData
                text: root.names[modelData]
                selected: root.days.indexOf(modelData) >= 0
                onClicked: root.days = selected ? root.days.filter(d => d !== modelData) : root.days.concat([modelData])
            }
        }
    }
    ClockInput {
        action: I18n.tr("Thêm báo thức")
        onPicked: (minutes, clock) => {
            const m = D.parseClock(clock);
            if (m === null) return;
            Alarms.add(root.pad(Math.floor(m / 60)) + ":" + root.pad(m % 60), root.days, "");
            root.days = [];
        }
    }
}
