import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import "../lib/datefmt.js" as D
import "../lib/ics.js" as Ics
import "../lib/lunar.js" as Lu
import qs.config

// Month grid (Monday first). Scroll or arrows to change month. Days with events from local
// calendars (Events, .ics) get a dot; with `agenda`, a click picks a day and its events are listed.
ColumnLayout {
    id: root
    // the colours it draws with: the shell's (default), or the desktop widget's — a widget without
    // a card in light mode keeps the dark palette over the wallpaper (5.37)
    property var pal: Theme.colors

    property date shown: new Date()
    property bool nav: true            // month title arrows
    readonly property var names: D.NAMES[I18n.lang] || D.NAMES.en   // unknown language → English
    property bool weekdays: true       // T2…CN header
    property bool otherMonths: true    // days of the previous/next month
    readonly property int year: shown.getFullYear()
    readonly property int month: shown.getMonth()
    // 6.5: ISO week numbers, the lunar date and holidays (calendar.region: auto = by the UI language)
    property bool weekNumbers: Config.get("calendar.weekNumbers", false)
    readonly property string region: Lu.region(Config.get("calendar.region", "auto"), I18n.lang)
    readonly property bool lunar: region !== "off"
    // the grid's items: a week number before each row (when shown), then its 7 days
    readonly property var items: {
        const out = [];
        for (let i = 0; i < 42; i++) {
            const d = cells[i];
            if (weekNumbers && i % 7 === 0) out.push({ week: Lu.isoWeek(d.getFullYear(), d.getMonth() + 1, d.getDate()) });
            const l = lunar ? Lu.solarToLunar(d.getFullYear(), d.getMonth() + 1, d.getDate(), Lu.TZ[region]) : null;
            out.push({ date: d, lunar: l, holidays: lunar ? Lu.holidays(d.getFullYear(), d.getMonth() + 1, d.getDate(), region, I18n.lang) : [] });
        }
        return out;
    }
    readonly property var pickedLunar: lunar ? Lu.solarToLunar(picked.getFullYear(), picked.getMonth() + 1, picked.getDate(), Lu.TZ[region]) : null
    readonly property var pickedHolidays: lunar ? Lu.holidays(picked.getFullYear(), picked.getMonth() + 1, picked.getDate(), region, I18n.lang) : []
    readonly property var cells: {
        const first = new Date(year, month, 1);
        const offset = (first.getDay() + 6) % 7;
        const out = [];
        for (let i = 0; i < 42; i++) out.push(new Date(year, month, 1 - offset + i));
        return out;
    }
    function shift(d: int): void { shown = new Date(year, month + d, 1); Events.ensure(); }
    property bool agenda: false
    property bool yearView: false      // 6.5.1
    property date picked: new Date()
    // today, kept current: the clock ticks once an hour (wall-clock aligned, so midnight and a
    // resume from suspend are caught); a binding on `new Date()` alone is never evaluated again
    property date today: new Date()
    SystemClock { id: hourly; precision: SystemClock.Hours; onDateChanged: root.rollTo(hourly.date) }
    // its timer stops while suspended: catch up on resume
    Connections { target: ShellState; function onWokeAtChanged() { root.rollTo(new Date()); } }
    function rollTo(now: date): void {
        const r = D.dayRoll(today, now, shown, picked);
        if (!r) return;
        today = now; shown = r.shown; picked = r.picked;
    }
    readonly property var marks: Events.events.length ? Ics.dayKeys(Events.between(cells[0].getTime(), cells[41].getTime() + 86400000)) : ({})
    readonly property var dayEvents: marks[Ics.dayKey(picked.getTime())] ?? []
    function span(o: var): string {
        if (o.allDay) return I18n.tr("Cả ngày");
        const f = t => Qt.formatTime(new Date(t), "hh:mm");
        return o.end > o.start ? f(o.start) + "–" + f(o.end) : f(o.start);
    }
    Component.onCompleted: Events.ensure()
    // a view shown again (a panel's window hides without changing `visible`: panels call this)
    function reopen(): void { Events.ensure(); rollTo(new Date()); picked = today; yearView = false; }
    onVisibleChanged: if (visible) reopen()

    spacing: Theme.spacing.small

    RowLayout {
        Layout.fillWidth: true
        // 6.5.1: a click on the title shows the whole year (the arrows then move a year)
        StyledText {
            Layout.fillWidth: true
            text: root.yearView ? String(root.year) : root.names.MMMM[root.month] + ", " + root.year
            font.weight: Font.DemiBold; size: "larger"; color: root.pal.m3onSurface
            TapHandler { enabled: root.nav; onTapped: root.yearView = !root.yearView }
            HoverHandler { enabled: root.nav; cursorShape: Qt.PointingHandCursor }
        }
        IconButton { visible: root.nav; icon: "chevron_left"; padding: 2; onClicked: root.shift(root.yearView ? -12 : -1) }
        IconButton { visible: root.nav; icon: "today"; padding: 2; onClicked: { root.shown = root.today; root.picked = root.today; } }
        IconButton { visible: root.nav; icon: "chevron_right"; padding: 2; onClicked: root.shift(root.yearView ? 12 : 1) }
    }
    YearCalendar {
        visible: root.yearView
        Layout.fillWidth: true
        year: root.year
        pal: root.pal
        names: root.names
        region: root.region
        today: root.today
        onPickMonth: m => { root.shown = new Date(root.year, m, 1); root.yearView = false; }
    }
    GridLayout {
        visible: !root.yearView
        columns: root.weekNumbers ? 8 : 7
        rowSpacing: 2
        columnSpacing: 2
        Repeater {
            model: root.weekdays ? (root.weekNumbers ? [""] : []).concat([1, 2, 3, 4, 5, 6, 0].map(i => root.names.ddd[i])) : []
            StyledText { required property string modelData; Layout.preferredWidth: modelData === "" ? 22 : 34; horizontalAlignment: Text.AlignHCenter; text: modelData; size: "small"; color: root.pal.m3onSurfaceVariant }
        }
        Repeater {
            model: root.items
            StyledRect {
                id: cell
                required property var modelData
                readonly property bool isWeek: modelData.week !== undefined
                readonly property date day: isWeek ? new Date(0) : modelData.date
                readonly property bool today: !isWeek && day.toDateString() === root.today.toDateString()
                readonly property bool inMonth: !isWeek && day.getMonth() === root.month
                readonly property bool shownDay: inMonth || root.otherMonths
                readonly property var occs: isWeek ? undefined : root.marks[Ics.dayKey(day.getTime())]
                readonly property bool marked: !!occs && shownDay
                readonly property bool holiday: !isWeek && modelData.holidays.length > 0 && shownDay
                readonly property bool isPicked: root.agenda && !isWeek && day.toDateString() === root.picked.toDateString()
                Layout.preferredWidth: isWeek ? 22 : 34
                Layout.preferredHeight: root.lunar ? 38 : 30
                radius: Theme.rounding.full
                color: today ? root.pal.m3primary : "transparent"
                border.width: isPicked && !today ? 1 : 0
                border.color: root.pal.m3primary
                Rectangle {
                    visible: cell.marked
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 2
                    width: 4; height: 4; radius: 2
                    // 6.24: the colour of the day's first remote calendar event, if any
                    color: cell.today ? root.pal.m3onPrimary : (cell.marked && cell.occs[0].color ? cell.occs[0].color : root.pal.m3tertiary)
                }
                MouseArea {
                    id: dayArea
                    anchors.fill: parent
                    enabled: !cell.isWeek && (root.agenda || cell.holiday)
                    hoverEnabled: cell.holiday
                    cursorShape: root.agenda ? Qt.PointingHandCursor : Qt.ArrowCursor
                    onClicked: if (root.agenda) root.picked = cell.day
                }
                Tooltip { target: cell; text: cell.holiday ? cell.modelData.holidays.join(" · ") : ""; hovered: dayArea.containsMouse && cell.holiday }
                Column {
                    anchors.centerIn: parent
                    spacing: -2
                    StyledText {
                        anchors.horizontalCenter: parent.horizontalCenter
                        text: cell.isWeek ? cell.modelData.week : cell.day.getDate()
                        visible: cell.isWeek || cell.shownDay
                        size: "small"
                        font.pixelSize: cell.isWeek ? Theme.fontSize.small - 2 : Theme.fontSize.small
                        font.weight: cell.today || cell.holiday ? Font.Bold : Font.Normal
                        color: cell.isWeek ? root.pal.m3outline : cell.today ? root.pal.m3onPrimary
                            : cell.holiday ? root.pal.m3error : cell.inMonth ? root.pal.m3onSurface : root.pal.m3outline
                    }
                    // the lunar day under it (6.5): "d/m" on the first of a lunar month
                    StyledText {
                        anchors.horizontalCenter: parent.horizontalCenter
                        visible: root.lunar && !cell.isWeek && cell.shownDay
                        text: cell.modelData.lunar ? Lu.lunarLabel(cell.modelData.lunar) : ""
                        font.pixelSize: Theme.fontSize.small - 3
                        color: cell.today ? root.pal.m3onPrimary : cell.modelData.lunar?.day === 1 ? root.pal.m3tertiary : root.pal.m3outline
                    }
                }
            }
        }
    }
    // the picked day's events, and "add an event" on that day
    property bool adding: false
    onPickedChanged: adding = false
    function save(): void {
        const t = title.text.trim();
        if (!t) { title.field.forceActiveFocus(); return; }
        const from = fromF.text.trim() ? D.parseClock(fromF.text) : null;
        const to = toF.text.trim() ? D.parseClock(toF.text) : null;
        if ((fromF.text.trim() && from === null) || (toF.text.trim() && to === null)) { badTime = true; return; }
        Events.add({ title: t, day: picked, from: from, to: from === null ? null : to, location: "" });
        adding = false;
    }
    property bool badTime: false
    ColumnLayout {
        visible: root.agenda && !root.yearView
        Layout.fillWidth: true
        Layout.maximumWidth: 7 * 34 + 6 * 2
        spacing: 2
        RowLayout {
            Layout.fillWidth: true
            StyledText {
                Layout.fillWidth: true
                text: (root.picked.toDateString() === root.today.toDateString() ? I18n.tr("Hôm nay") : Qt.formatDate(root.picked, "dd/MM/yyyy"))
                    + (root.pickedLunar ? " · " + I18n.tr("Âm lịch") + " " + root.pickedLunar.day + "/" + root.pickedLunar.month + (root.pickedLunar.leap ? " " + I18n.tr("(nhuận)") : "") : "")
                size: "small"; font.weight: Font.DemiBold; color: root.pal.m3onSurfaceVariant
            }
            IconButton {
                icon: root.adding ? "close" : "add"; padding: 2
                tooltip: root.adding ? I18n.tr("Huỷ") : I18n.tr("Thêm sự kiện vào ngày này")
                onClicked: {
                    root.adding = !root.adding;
                    if (root.adding) { title.text = ""; fromF.text = ""; toF.text = ""; root.badTime = false; title.field.forceActiveFocus(); }
                }
            }
        }
        // new event: title, optional from / to ("10:20", "10:20 AM"); no time = all day
        ColumnLayout {
            visible: root.adding
            Layout.fillWidth: true
            spacing: 4
            SearchField {
                id: title
                Layout.fillWidth: true; implicitHeight: 32; icon: "event"
                placeholder: I18n.tr("Tên sự kiện")
                field.onAccepted: root.save()
            }
            RowLayout {
                Layout.fillWidth: true
                spacing: 4
                SearchField { id: fromF; Layout.fillWidth: true; implicitWidth: 60; implicitHeight: 32; icon: ""; placeholder: I18n.tr("Từ"); field.onAccepted: root.save(); onTextChanged: root.badTime = false }
                SearchField { id: toF; Layout.fillWidth: true; implicitWidth: 60; implicitHeight: 32; icon: ""; placeholder: I18n.tr("Đến"); field.onAccepted: root.save(); onTextChanged: root.badTime = false }
                IconButton { icon: "check"; padding: 4; tooltip: I18n.tr("Lưu"); onClicked: root.save() }
            }
            StyledText {
                Layout.fillWidth: true; wrapMode: Text.Wrap; size: "small"
                text: root.badTime ? I18n.tr("Giờ không hợp lệ (vd 10:20, 10:20 AM, 9:05 CH)") : I18n.tr("Giờ: 10:20 hoặc 10:20 AM · bỏ trống = cả ngày")
                color: root.badTime ? root.pal.m3error : root.pal.m3outline
            }
        }
        StyledText { visible: root.pickedHolidays.length > 0; Layout.fillWidth: true; wrapMode: Text.Wrap; text: root.pickedHolidays.join(" · "); size: "small"; font.weight: Font.DemiBold; color: root.pal.m3error }
        StyledText { visible: Events.error !== ""; Layout.fillWidth: true; wrapMode: Text.Wrap; text: Events.error; size: "small"; color: root.pal.m3error }
        StyledText { visible: root.dayEvents.length === 0 && !root.adding; text: I18n.tr("Không có sự kiện"); size: "small"; color: root.pal.m3outline }
        Repeater {
            model: root.dayEvents.slice(0, 6)
            RowLayout {
                required property var modelData
                Layout.fillWidth: true
                spacing: Theme.spacing.small
                Rectangle { Layout.preferredWidth: 3; Layout.preferredHeight: evCol.implicitHeight; radius: 1; color: parent.modelData.color || root.pal.m3tertiary }
                ColumnLayout {
                    id: evCol
                    Layout.fillWidth: true
                    spacing: 0
                    StyledText { Layout.fillWidth: true; text: parent.parent.modelData.title || I18n.tr("(không tên)"); size: "small"; elide: Text.ElideRight; color: root.pal.m3onSurface }
                    StyledText {
                        Layout.fillWidth: true
                        text: root.span(parent.parent.modelData) + (parent.parent.modelData.location ? " · " + parent.parent.modelData.location : "")
                        size: "small"; color: root.pal.m3onSurfaceVariant; elide: Text.ElideRight
                    }
                }
            }
        }
        StyledText { visible: root.dayEvents.length > 6; text: I18n.tr("+%1 sự kiện khác").arg(root.dayEvents.length - 6); size: "small"; color: root.pal.m3outline }
    }
    WheelStepper { onStep: d => root.shift(-d) }
}
