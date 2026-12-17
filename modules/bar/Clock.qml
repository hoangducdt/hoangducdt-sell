import QtQuick
import QtQuick.Layouts
import Quickshell
import Quickshell.Io
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/datefmt.js" as D
import "../../lib/worldclock.js" as W
import "../../lib/proc.js" as Proc

// Bar clock. bar.clock.face: digital | rolling | split | material | calendar | default | classic |
// stacked | badge. bar.clock.seconds / bar.clock.showDate. Click opens the dashboard.
Item {
    id: root

    property string screenName: ""          // the bar's screen: its own settings (Config.forScreen), "" = common
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    property string faceOverride: ""       // Settings previews render a specific face
    // vertical bar: every face becomes a stack (hours over minutes, …) in the face's colours
    property bool vertical: Theme.barVerticalFor(root.screenName)
    readonly property string face: faceOverride || Config.forScreen("bar", root.screenName, "clock.face", "digital")
    readonly property bool seconds: Config.forScreen("bar", root.screenName, "clock.seconds", false)
    readonly property bool showDate: Config.forScreen("bar", root.screenName, "clock.showDate", true)
    readonly property string time: Theme.fmtTime(clock.date, seconds)
    readonly property string hh: Theme.fmtHour(clock.date)
    readonly property string mm: Qt.formatDateTime(clock.date, "mm")
    readonly property string ss: Qt.formatDateTime(clock.date, "ss")
    // bar.clock.dateStyle: a date pattern preset from lib/datefmt.js or "custom" (bar.clock.dateFormat);
    // names (Monday / Thứ Hai / 星期一) follow the UI language. dateStyleOverride: Settings previews.
    property string dateStyleOverride: ""
    // configs that set their own bar.clock.dateFormat (before date styles existed) keep it
    readonly property var dpreset: D.preset(dateStyleOverride || Config.clockDateStyle(root.screenName))
    readonly property string lang: Theme.dateLang
    readonly property string date: D.fmt(clock.date, dpreset.pattern || Config.forScreen("bar", root.screenName, "clock.dateFormat", "ddd, dd/MM"), lang)
    function df(pattern: string): string { return D.fmt(clock.date, pattern, lang); }

    readonly property real thick: root.barS.height - Theme.padding.normal
    implicitWidth: vertical ? thick : loader.implicitWidth
    implicitHeight: vertical ? loader.implicitHeight : thick

    SystemClock {
        id: clock
        // seconds redraw the whole bar window every second (~2 % CPU on two screens, audit 3 R5#1):
        // not while nobody sees it (screens dimmed / off, the lock screen over it)
        precision: root.seconds && !Idle.blanking && !ShellState.locked ? SystemClock.Seconds : SystemClock.Minutes
    }

    Loader {
        id: loader
        anchors.centerIn: parent
        sourceComponent: root.vertical ? verticalC : ({ digital: digitalC, rolling: rollingC, split: splitC, material: materialC, calendar: calendarC,
                            classic: classicC, stacked: stackedC, badge: badgeC })[root.face] ?? defaultC
    }

    // Vertical bar: one block per field, stacked; pill faces keep their colours.
    Component {
        id: verticalC
        ColumnLayout {
            readonly property bool pills: ["split", "material", "badge", "digital", "rolling"].indexOf(root.face) >= 0
            spacing: 3
            Repeater {
                model: [
                    { t: root.hh, c: Theme.colors.m3primary, on: Theme.colors.m3onPrimary, big: true },
                    { t: root.mm, c: root.face === "material" ? Theme.colors.m3tertiaryContainer : Theme.colors.m3secondaryContainer,
                      on: root.face === "material" ? Theme.colors.m3onTertiaryContainer : Theme.colors.m3onSecondaryContainer, big: true }
                ].concat(root.seconds ? [{ t: root.ss, c: Theme.colors.m3surfaceContainerHighest, on: Theme.colors.m3onSurfaceVariant, big: false }] : [])
                 .concat(Theme.hour12 ? [{ t: Theme.ampm(clock.date), c: Theme.colors.m3tertiaryContainer, on: Theme.colors.m3onTertiaryContainer, big: false }] : [])
                StyledRect {
                    required property var modelData
                    Layout.alignment: Qt.AlignHCenter
                    implicitWidth: root.thick
                    implicitHeight: vt.implicitHeight + 6
                    radius: Theme.rounding.normal
                    color: parent.pills ? modelData.c : "transparent"
                    StyledText {
                        id: vt
                        anchors.centerIn: parent
                        text: parent.modelData.t
                        font.pixelSize: parent.modelData.big ? Theme.fontSize.normal : Theme.fontSize.small - 1
                        font.weight: Font.Bold
                        font.family: Theme.monoFamily
                        color: parent.parent.pills ? parent.modelData.on : parent.modelData.big ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
                    }
                }
            }
            // date: day over month (short)
            StyledText {
                visible: root.showDate
                Layout.alignment: Qt.AlignHCenter
                Layout.topMargin: 2
                text: Qt.formatDateTime(clock.date, "dd")
                font.pixelSize: Theme.fontSize.small; font.weight: Font.Bold
                color: Theme.colors.m3onSurface
            }
            StyledText {
                visible: root.showDate
                Layout.alignment: Qt.AlignHCenter
                text: root.df("MMM").toUpperCase()
                font.pixelSize: Theme.fontSize.small - 3; font.weight: Font.DemiBold
                color: Theme.colors.m3onSurfaceVariant
            }
        }
    }
    Component {
        id: defaultC
        RowLayout {
            spacing: Theme.spacing.small
            MaterialIcon { icon: "schedule"; fallback: "󰥔"; color: Theme.colors.m3primary; font.pixelSize: root.barS.iconSize }
            StyledText { text: root.time; font.weight: Font.DemiBold }
            StyledText { text: root.date; color: Theme.colors.m3onSurfaceVariant; size: "small" }
        }
    }
    // LCD-style pill, seven-segment digits.
    Component {
        id: digitalC
        StyledRect {
            implicitWidth: seg.parent.implicitWidth + Theme.padding.normal * 2
            implicitHeight: root.thick
            radius: Theme.rounding.full
            color: Theme.colors.m3surfaceContainerHighest
            Row {
                anchors.centerIn: parent
                spacing: 4
                SegmentClock {
                    id: seg
                    anchors.verticalCenter: parent.verticalCenter
                    // 7-segment digits only: the AM/PM marker is drawn as text next to them
                    text: Theme.fmtTime(clock.date, root.seconds, false)   // the marker is drawn beside
                    digitHeight: Math.max(10, Math.round(root.thick * 0.78))
                    color: Theme.colors.m3primary
                }
                StyledText {
                    visible: Theme.hour12
                    anchors.verticalCenter: parent.verticalCenter
                    text: Theme.ampm(clock.date)
                    font.pixelSize: Theme.fontSize.small - 1; font.weight: Font.Bold
                    color: Theme.colors.m3primary
                }
            }
        }
    }
    // Odometer digits in a pill + date pill.
    Component {
        id: rollingC
        RowLayout {
            spacing: Theme.spacing.small
            StyledRect {
                implicitWidth: rt.implicitWidth + Theme.padding.large * 2
                implicitHeight: root.thick
                radius: Theme.rounding.full
                color: Theme.colors.m3surfaceContainerHighest
                RollingText { id: rt; anchors.centerIn: parent; text: root.time; color: Theme.colors.m3primary; stillFrom: root.seconds ? root.time.lastIndexOf(":") + 1 : -1 }
            }
            StyledRect {
                visible: root.showDate
                implicitWidth: dt.implicitWidth + Theme.padding.large * 2
                implicitHeight: root.thick
                radius: Theme.rounding.full
                color: Theme.colors.m3surfaceContainerHighest
                StyledText { id: dt; anchors.centerIn: parent; text: root.date; size: "small"; font.weight: Font.DemiBold; color: Theme.colors.m3onSurfaceVariant }
            }
        }
    }
    // Hours · minutes · (seconds) · day as separate pills.
    Component {
        id: splitC
        RowLayout {
            id: split
            spacing: 4
            // (cells kept while their number stays: a fresh array of objects each second made
            // every pill and its RollingText anew — audit 3 R5#1)
            readonly property var cells: [
                    { t: root.hh, c: Theme.colors.m3primary, on: Theme.colors.m3onPrimary },
                    { t: root.mm, c: Theme.colors.m3secondaryContainer, on: Theme.colors.m3onSecondaryContainer }
                ].concat(root.seconds ? [{ t: root.ss, c: Theme.colors.m3surfaceContainerHighest, on: Theme.colors.m3onSurfaceVariant, still: true }] : [])
                 .concat(Theme.hour12 ? [{ t: Theme.ampm(clock.date), c: Theme.colors.m3tertiaryContainer, on: Theme.colors.m3onTertiaryContainer }] : [])
                 .concat(root.showDate ? [{ t: root.date, c: Theme.colors.m3surfaceContainerHighest, on: Theme.colors.m3onSurface }] : [])
            Repeater {
                model: split.cells.length
                StyledRect {
                    required property int index
                    readonly property var modelData: split.cells[index]
                    implicitWidth: Math.max(root.thick, st.implicitWidth + Theme.padding.normal * 2)
                    implicitHeight: root.thick
                    radius: Theme.rounding.full
                    color: modelData.c
                    RollingText { id: st; anchors.centerIn: parent; text: parent.modelData.t; color: parent.modelData.on; pixelSize: Theme.fontSize.normal; stillFrom: parent.modelData.still ? 0 : -1 }
                }
            }
        }
    }
    // Material: bold HH / MM blocks + a date block (big day number, weekday over month).
    Component {
        id: materialC
        RowLayout {
            spacing: 4
            StyledRect {
                implicitWidth: mh.implicitWidth + Theme.padding.normal * 2
                implicitHeight: root.thick
                radius: Theme.rounding.normal
                color: Theme.colors.m3primary
                StyledText { id: mh; anchors.centerIn: parent; text: root.hh; font.pixelSize: Math.min(Theme.fontSize.larger, Math.round(root.thick * 0.8)); font.weight: Font.Black; color: Theme.colors.m3onPrimary }
            }
            StyledRect {
                implicitWidth: mmRow.implicitWidth + Theme.padding.normal * 2
                implicitHeight: root.thick
                radius: Theme.rounding.normal
                color: Theme.colors.m3tertiaryContainer
                Row {
                    id: mmRow
                    anchors.centerIn: parent
                    spacing: 3
                    StyledText { text: root.mm; font.pixelSize: Math.min(Theme.fontSize.larger, Math.round(root.thick * 0.8)); font.weight: Font.Black; color: Theme.colors.m3onTertiaryContainer }
                    StyledText { visible: root.seconds; anchors.bottom: parent.bottom; anchors.bottomMargin: 2; text: root.ss; size: "small"; color: Theme.colors.m3onTertiaryContainer }
                }
            }
            StyledRect {
                visible: root.showDate
                implicitWidth: md.implicitWidth + Theme.padding.normal * 2
                implicitHeight: root.thick
                radius: Theme.rounding.normal
                color: Theme.colors.m3surfaceContainerHighest
                RowLayout {
                    id: md
                    anchors.centerIn: parent
                    spacing: 5
                    StyledText { text: Qt.formatDateTime(clock.date, "dd"); font.pixelSize: Math.min(Theme.fontSize.larger, Math.round(root.thick * 0.8)); font.weight: Font.Black; color: Theme.colors.m3primary }
                    ColumnLayout {
                        spacing: -3
                        StyledText { text: root.df("ddd").toUpperCase(); font.pixelSize: Theme.fpx(9); font.weight: Font.Bold; color: Theme.colors.m3onSurface }
                        StyledText { text: root.df("MMM").toUpperCase(); font.pixelSize: Theme.fpx(9); color: Theme.colors.m3onSurfaceVariant }
                    }
                }
            }
        }
    }
    // Calendar badge (coloured month header + day number) next to the time.
    Component {
        id: calendarC
        RowLayout {
            spacing: Theme.spacing.small
            // little calendar page: coloured header (month name when there's room) over the day
            Rectangle {
                id: cal
                readonly property bool roomy: root.thick >= 26
                readonly property real head: roomy ? Math.round(root.thick * 0.36) : Math.max(3, Math.round(root.thick * 0.2))
                implicitWidth: Math.round(root.thick * (roomy ? 1.0 : 1.15))
                implicitHeight: root.thick
                radius: Theme.rounding.small / 2
                color: Theme.colors.m3surfaceContainerHighest
                clip: true
                Rectangle {
                    width: parent.width
                    height: cal.head
                    color: Theme.colors.m3primary
                    StyledText {
                        visible: cal.roomy
                        anchors.centerIn: parent
                        text: root.df("MMM").toUpperCase()
                        font.pixelSize: Math.max(7, Math.round(cal.head * 0.75)); font.weight: Font.Bold
                        color: Theme.colors.m3onPrimary
                    }
                }
                StyledText {
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.verticalCenter: parent.verticalCenter
                    anchors.verticalCenterOffset: cal.head / 2
                    text: Qt.formatDateTime(clock.date, "d")
                    font.pixelSize: Math.max(8, Math.round((root.thick - cal.head) * 0.78))
                    font.weight: Font.Black
                    color: Theme.colors.m3onSurface
                }
            }
            StyledText { text: root.time; font.weight: Font.Bold }
            StyledText { visible: root.showDate; text: root.df("dddd"); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        }
    }
    Component {
        id: classicC
        StyledText { text: root.time; font.weight: Font.Bold; size: "larger" }
    }
    Component {
        id: stackedC
        ColumnLayout {
            spacing: -2
            StyledText { Layout.alignment: Qt.AlignHCenter; text: root.time; font.weight: Font.Bold; font.pixelSize: Theme.fontSize.normal }
            StyledText { Layout.alignment: Qt.AlignHCenter; text: root.date; font.pixelSize: Theme.fontSize.small - 1; color: Theme.colors.m3onSurfaceVariant }
        }
    }
    Component {
        id: badgeC
        RowLayout {
            spacing: Theme.spacing.small
            StyledRect {
                implicitWidth: t.implicitWidth + Theme.padding.normal * 2
                implicitHeight: root.thick
                radius: Theme.rounding.full
                color: Theme.colors.m3primary
                StyledText { id: t; anchors.centerIn: parent; text: root.time; font.weight: Font.Bold; color: Theme.colors.m3onPrimary }
            }
            StyledText { text: root.date; size: "small"; color: Theme.colors.m3onSurfaceVariant }
        }
    }

    MouseArea {
        id: area
        anchors.fill: parent
        cursorShape: Qt.PointingHandCursor
        enabled: root.faceOverride === ""
        hoverEnabled: root.zones.length > 0
        onClicked: ShellState.openDashboard(0)
        // world clock (5.49): the offsets asked for again on every hover — right across DST, no polling
        onContainsMouseChanged: if (containsMouse && root.zones.length > 0 && !zoneProc.running) {
            zoneProc.command = Proc.run(W.argv(root.zones));
            zoneProc.running = true;
        }
    }
    // bar.clock.zones: "Asia/Tokyo, Europe/London=London" (lib/worldclock.js)
    readonly property var zones: W.zones(Config.forScreen("bar", root.screenName, "clock.zones", ""))
    // (its value is a new object on every Config.set: the handler watches this — audit 10 R5#1/#2)
    readonly property string zonesKey: JSON.stringify(zones)
    property string zoneText: ""
    onZonesKeyChanged: zoneText = ""
    Process {
        id: zoneProc
        stdout: StdioCollector {
            onStreamFinished: {
                const now = new Date(), offs = W.offsets(text, root.zones.length);
                root.zoneText = root.zones.map((z, i) => {
                    if (offs[i] === null) return z.label + "  ?";
                    const d = W.shift(now, offs[i]), dd = W.dayDiff(now, d);
                    return z.label + "  " + Theme.fmtTime(d, false) + (dd > 0 ? "  +1" : dd < 0 ? "  −1" : "");
                }).join("\n");
            }
        }
    }
    BarInfo { target: root; icon: "schedule"; text: root.zoneText; hovered: area.containsMouse && root.zoneText !== "" }
    HoverOpen { isOpen: ShellState.openPanel === "dashboard" && ShellState.dashboardTab === 0; onOpen: ShellState.openDashboard(0) }
}
