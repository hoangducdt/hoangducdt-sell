import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/orbit.js" as Orbit

// Dashboard overview: calendar · clock in a round core with the forecast orbiting it · current
// weather + stats.
RowLayout {
    id: root

    property bool active: true
    readonly property var f: Weather.forecast
    readonly property var hours: f?.hours ?? []

    // Hold weather updates while visible (balanced acquire/release).
    property bool held: false
    readonly property bool want: active && visible
    onWantChanged: {
        if (want && !held) { held = true; Weather.acquire(); }
        else if (!want && held) { held = false; Weather.release(); }
    }
    Component.onDestruction: if (held) Weather.release()

    spacing: Theme.spacing.extraLarge
    implicitHeight: 470
    Layout.preferredHeight: 470

    // (ticks only while the dashboard shows: a second timer waking the shell for nothing — audit 5 R5#3)
    SystemClock { id: clock; precision: SystemClock.Seconds; enabled: root.active }

    MonthCalendar { id: cal; Layout.alignment: Qt.AlignVCenter; agenda: true }
    onActiveChanged: if (active) cal.reopen()

    // Clock + date in a round core (a flowing wave for its edge), the forecast as planets
    // orbiting it: the next 8 slots (every 3 h) from now, "now" accented. The orbit turns slowly
    // and stops under the mouse; the wheel moves through later slots.
    Item {
        id: centre
        Layout.fillWidth: true
        Layout.fillHeight: true
        Layout.minimumWidth: 460
        Layout.minimumHeight: 440

        readonly property var slots: root.f?.strip ?? []
        readonly property int live: root.f?.stripNow ?? 0
        property int offset: 0                       // wheel: later slots
        onSlotsChanged: offset = 0
        readonly property var sats: slots.slice(live + offset, live + offset + 8)
        readonly property real cx: width / 2
        readonly property real cy: height / 2
        // a circular ring (never an ellipse): planets of 52 px, room above/below for day and time
        readonly property real r: Orbit.ringRadius(width, height, 52, 30)
        property real angle: 0
        // one turn in 2 minutes (~3°/s): stepped 10 times a second (under a pixel per step) instead of
        // placing every planet again in JS on each frame (12–15 % CPU while the dashboard was open)
        Timer {
            interval: 100
            repeat: true
            running: root.want && !satHover.hovered && !Theme.performance
            onTriggered: centre.angle = (centre.angle + Math.PI * 2 * interval / 120000) % (Math.PI * 2)
        }
        HoverHandler { id: satHover }
        WheelHandler {
            onWheel: e => {
                const d = (e.angleDelta.y || e.angleDelta.x) > 0 ? -1 : 1;
                centre.offset = Math.max(0, Math.min(Math.max(0, centre.slots.length - centre.live - 8), centre.offset + d));
            }
        }

        // the orbit
        DottedRing {
            anchors.centerIn: parent
            radius: centre.r
            visible: centre.sats.length > 0
        }
        // forecast planets: icon + temperature inside, the time below, a new day above; "now" accented
        Repeater {
            model: centre.sats
            Planet {
                required property var modelData
                required property int index
                readonly property var p: Orbit.place(centre.cx, centre.cy, centre.r, centre.angle - Math.PI / 2, index, centre.sats.length)
                x: p.x - width / 2
                y: p.y - height / 2
                depth: p.depth
                size: 52
                running: root.want
                accent: modelData.now === true
                icon: modelData.icon
                text: modelData.temp + "°"
                label: modelData.time
                topLabel: modelData.day
            }
        }
        // the core: time and date
        Item {
            anchors.centerIn: parent
            width: Math.min(160, centre.r * 2 - 52 - 70); height: width
            z: 5
            WaveRing {
                anchors.centerIn: parent
                width: parent.width + 36; height: width
                radius: parent.width / 2 + 8
                amplitude: 4
                running: root.want
            }
            StyledRect {
                anchors.fill: parent
                radius: width / 2
                color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
            }
            ColumnLayout {
                anchors.centerIn: parent
                spacing: 0
                // the desktop clock widget's look: bold figures, a small AM/PM on the baseline
                RowLayout {
                    Layout.alignment: Qt.AlignHCenter
                    spacing: 3
                    StyledText {
                        text: Theme.fmtTime(clock.date, false, false)
                        font.pixelSize: Theme.fpx(40)
                        font.weight: Font.Bold
                        color: Theme.colors.m3primary
                        style: Text.Raised; styleColor: Qt.alpha("#000000", 0.25)
                    }
                    StyledText {
                        visible: Theme.hour12
                        Layout.alignment: Qt.AlignBottom
                        Layout.bottomMargin: 7
                        text: Theme.ampm(clock.date)
                        font.pixelSize: Theme.fpx(12)
                        font.weight: Font.Bold
                        color: Theme.colors.m3primary
                    }
                }
                StyledText {
                    Layout.alignment: Qt.AlignHCenter
                    text: Theme.fmtDate(clock.date, "dddd").toUpperCase()
                    font.letterSpacing: 1.5; font.weight: Font.DemiBold
                    size: "small"
                    color: Theme.colors.m3primary
                }
                StyledText {
                    Layout.alignment: Qt.AlignHCenter
                    text: Theme.fmtDate(clock.date, "dd MMMM yyyy")
                    size: "small"
                    color: Theme.colors.m3onSurfaceVariant
                }
            }
        }
        StyledText {
            visible: centre.slots.length === 0
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            text: Weather.city ? (Weather.error || I18n.tr("Đang tải thời tiết…")) : I18n.tr("Đặt thành phố trong Cài đặt → Chung → Thời tiết")
            size: "small"
            color: Theme.colors.m3outline
        }
    }

    // Current weather
    ColumnLayout {
        Layout.preferredWidth: 260
        Layout.alignment: Qt.AlignVCenter
        spacing: Theme.spacing.small
        StyledText {
            Layout.alignment: Qt.AlignRight
            text: Theme.fmtDate(clock.date, "dddd").toUpperCase()
            font.letterSpacing: 2
            size: "small"
            color: Theme.colors.m3onSurfaceVariant
        }
        RowLayout {
            Layout.alignment: Qt.AlignRight
            MaterialIcon { icon: root.f?.icon ?? "cloud_off"; fill: 1; font.pixelSize: 40; color: Theme.colors.m3primary }
            StyledText { text: root.f ? root.f.temp + Weather.unitLabel : "--°"; font.pixelSize: Theme.fpx(64); font.weight: Font.Light; color: Theme.colors.m3onSurface }
        }
        StyledText { Layout.alignment: Qt.AlignRight; text: (Weather.place || Weather.city || "").toUpperCase(); font.letterSpacing: 1.5; font.weight: Font.Bold }
        StyledText { Layout.alignment: Qt.AlignRight; text: I18n.tr(root.f?.label ?? "").toUpperCase(); font.letterSpacing: 1.5; size: "small"; color: Theme.colors.m3onSurfaceVariant }
        Item { implicitHeight: Theme.spacing.normal }
        GridLayout {
            Layout.fillWidth: true
            columns: 2
            rowSpacing: Theme.spacing.small
            columnSpacing: Theme.spacing.small
            Repeater {
                model: [
                    { icon: "air", value: root.f ? Math.round(root.f.wind) + " km/h" : "--", label: I18n.tr("Gió") },
                    { icon: "water_drop", value: root.f ? root.f.humidity + "%" : "--", label: I18n.tr("Độ ẩm") },
                    { icon: "umbrella", value: root.f?.rain !== null && root.f?.rain !== undefined ? root.f.rain + "%" : "--", label: I18n.tr("Mưa") },
                    { icon: "thermostat", value: root.f?.feels !== null && root.f?.feels !== undefined ? root.f.feels + "°" : "--", label: I18n.tr("Cảm giác") }
                ]
                StyledRect {
                    required property var modelData
                    Layout.fillWidth: true
                    implicitHeight: 48
                    radius: Theme.rounding.normal
                    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
                    RowLayout {
                        anchors.fill: parent
                        anchors.leftMargin: Theme.padding.normal
                        spacing: Theme.spacing.small
                        MaterialIcon { icon: parent.parent.modelData.icon; color: Theme.colors.m3primary; font.pixelSize: 18 }
                        ColumnLayout {
                            spacing: 0
                            StyledText { text: parent.parent.parent.modelData.value; font.weight: Font.Bold; size: "small" }
                            StyledText { text: parent.parent.parent.modelData.label; size: "small"; color: Theme.colors.m3onSurfaceVariant }
                        }
                    }
                }
            }
        }
    }
}
