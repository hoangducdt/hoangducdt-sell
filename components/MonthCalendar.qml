import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import "../lib/datefmt.js" as D
import "../lib/ics.js" as Ics

// Month grid (Monday first). Scroll or arrows to change month. Days with events from local
// calendars (Events, .ics) get a dot; with `agenda`, a click picks a day and its events are listed.
ColumnLayout {
    id: root

    property date shown: new Date()
    property bool nav: true            // month title arrows
    readonly property var names: D.NAMES[I18n.lang] || D.NAMES.en   // unknown language → English
    property bool weekdays: true       // T2…CN header
    property bool otherMonths: true    // days of the previous/next month
    readonly property int year: shown.getFullYear()
    readonly property int month: shown.getMonth()
    readonly property var cells: {
        const first = new Date(year, month, 1);
        const offset = (first.getDay() + 6) % 7;
        const out = [];
        for (let i = 0; i < 42; i++) out.push(new Date(year, month, 1 - offset + i));
        return out;
    }
    function shift(d: int): void { shown = new Date(year, month + d, 1); Events.ensure(); }
    property bool agenda: false
    property date picked: new Date()
    readonly property var marks: Events.events.length ? Ics.dayKeys(Events.between(cells[0].getTime(), cells[41].getTime() + 86400000)) : ({})
    readonly property var dayEvents: marks[Ics.dayKey(picked.getTime())] ?? []
    function span(o: var): string {
        if (o.allDay) return I18n.tr("Cả ngày");
        const f = t => Qt.formatTime(new Date(t), "hh:mm");
        return o.end > o.start ? f(o.start) + "–" + f(o.end) : f(o.start);
    }
    Component.onCompleted: Events.ensure()
    // a view shown again (a panel's window hides without changing `visible`: panels call this)
    function reopen(): void { Events.ensure(); picked = new Date(); }
    onVisibleChanged: if (visible) reopen()

    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        StyledText { Layout.fillWidth: true; text: root.names.MMMM[root.month] + ", " + root.year; font.weight: Font.DemiBold; size: "larger" }
        IconButton { visible: root.nav; icon: "chevron_left"; padding: 2; onClicked: root.shift(-1) }
        IconButton { visible: root.nav; icon: "today"; padding: 2; onClicked: root.shown = new Date() }
        IconButton { visible: root.nav; icon: "chevron_right"; padding: 2; onClicked: root.shift(1) }
    }
    GridLayout {
        columns: 7
        rowSpacing: 2
        columnSpacing: 2
        Repeater {
            model: root.weekdays ? [1, 2, 3, 4, 5, 6, 0].map(i => root.names.ddd[i]) : []
            StyledText { required property string modelData; Layout.preferredWidth: 34; horizontalAlignment: Text.AlignHCenter; text: modelData; size: "small"; color: Theme.colors.m3onSurfaceVariant }
        }
        Repeater {
            model: root.cells
            StyledRect {
                required property var modelData
                readonly property bool today: modelData.toDateString() === new Date().toDateString()
                readonly property bool inMonth: modelData.getMonth() === root.month
                readonly property bool marked: !!root.marks[Ics.dayKey(modelData.getTime())] && (inMonth || root.otherMonths)
                readonly property bool isPicked: root.agenda && modelData.toDateString() === root.picked.toDateString()
                Layout.preferredWidth: 34
                Layout.preferredHeight: 30
                radius: Theme.rounding.full
                color: today ? Theme.colors.m3primary : "transparent"
                border.width: isPicked && !today ? 1 : 0
                border.color: Theme.colors.m3primary
                Rectangle {
                    visible: parent.marked
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 2
                    width: 4; height: 4; radius: 2
                    color: parent.today ? Theme.colors.m3onPrimary : Theme.colors.m3tertiary
                }
                MouseArea {
                    anchors.fill: parent
                    enabled: root.agenda
                    cursorShape: enabled ? Qt.PointingHandCursor : Qt.ArrowCursor
                    onClicked: root.picked = parent.modelData
                }
                StyledText {
                    anchors.centerIn: parent
                    text: parent.modelData.getDate()
                    visible: parent.inMonth || root.otherMonths
                    size: "small"
                    font.weight: parent.today ? Font.Bold : Font.Normal
                    color: parent.today ? Theme.colors.m3onPrimary : parent.inMonth ? Theme.colors.m3onSurface : Theme.colors.m3outline
                }
            }
        }
    }
    // the picked day's events (only once some calendar has events)
    ColumnLayout {
        visible: root.agenda && Events.events.length > 0
        Layout.fillWidth: true
        Layout.maximumWidth: 7 * 34 + 6 * 2
        spacing: 2
        StyledText {
            text: root.picked.toDateString() === new Date().toDateString() ? I18n.tr("Hôm nay") : Qt.formatDate(root.picked, "dd/MM/yyyy")
            size: "small"; font.weight: Font.DemiBold; color: Theme.colors.m3onSurfaceVariant
        }
        StyledText { visible: root.dayEvents.length === 0; text: I18n.tr("Không có sự kiện"); size: "small"; color: Theme.colors.m3outline }
        Repeater {
            model: root.dayEvents.slice(0, 6)
            RowLayout {
                required property var modelData
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                Rectangle { Layout.preferredWidth: 3; Layout.preferredHeight: evCol.implicitHeight; radius: 1; color: Theme.colors.m3tertiary }
                ColumnLayout {
                    id: evCol
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { Layout.fillWidth: true; text: parent.parent.modelData.title || I18n.tr("(không tên)"); size: "small"; elide: Text.ElideRight }
                    StyledText {
                        Layout.fillWidth: true
                        text: root.span(parent.parent.modelData) + (parent.parent.modelData.location ? " · " + parent.parent.modelData.location : "")
                        size: "small"; color: Theme.colors.m3onSurfaceVariant; elide: Text.ElideRight
                    }
                }
            }
        }
        StyledText { visible: root.dayEvents.length > 6; text: I18n.tr("+%1 sự kiện khác").arg(root.dayEvents.length - 6); size: "small"; color: Theme.colors.m3outline }
    }
    WheelStepper { onStep: d => root.shift(-d) }
}
