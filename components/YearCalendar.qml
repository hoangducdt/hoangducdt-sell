import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import "../lib/datefmt.js" as D
import "../lib/lunar.js" as Lu

// 6.5.1: the whole year, 12 small months (MonthCalendar's year view). Today in the primary colour,
// holidays (when a calendar region is on) in red; a click on a month opens it.
GridLayout {
    id: root

    property int year: new Date().getFullYear()
    property var pal: Theme.colors
    property var names: D.NAMES.en
    property string region: "off"
    property date today: new Date()
    signal pickMonth(int month)

    columns: 3
    // the day width that fits 3 × 7 days in the width given (Layout.fillWidth), never under 10 px
    readonly property real cell: Math.max(10, Math.floor((width - 2 * columnSpacing) / 21))
    rowSpacing: Theme.spacing.normal
    columnSpacing: Theme.spacing.normal

    Repeater {
        model: 12
        ColumnLayout {
            id: mon
            required property int index
            spacing: 1
            StyledText {
                text: root.names.MMMM[mon.index]
                size: "small"
                font.weight: Font.DemiBold
                color: root.year === root.today.getFullYear() && mon.index === root.today.getMonth() ? root.pal.m3primary : root.pal.m3onSurface
            }
            Grid {
                columns: 7
                spacing: 0
                Repeater {
                    model: D.monthDays(root.year, mon.index)
                    StyledText {
                        required property int modelData
                        readonly property bool isToday: modelData > 0 && root.year === root.today.getFullYear() && mon.index === root.today.getMonth() && modelData === root.today.getDate()
                        readonly property bool holiday: modelData > 0 && root.region !== "off" && Lu.holidays(root.year, mon.index + 1, modelData, root.region, I18n.lang).length > 0
                        width: root.cell
                        horizontalAlignment: Text.AlignHCenter
                        text: modelData > 0 ? modelData : ""
                        font.pixelSize: Math.round(root.cell * 0.7)
                        font.weight: isToday ? Font.Bold : Font.Normal
                        color: isToday ? root.pal.m3primary : holiday ? root.pal.m3error : root.pal.m3onSurfaceVariant
                    }
                }
            }
            TapHandler { onTapped: root.pickMonth(mon.index) }
        }
    }
}
