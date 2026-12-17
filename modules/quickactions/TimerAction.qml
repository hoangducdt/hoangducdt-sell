import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../settings"
import "../../lib/pomodoro.js" as Pomo

ColumnLayout {
    id: root
    spacing: Theme.spacing.large
    // 6.22 / 6.14: countdown · stopwatch · alarms, one at a time
    property string view: "timer"
    Segmented {
        Layout.alignment: Qt.AlignHCenter
        options: [{ value: "timer", label: I18n.tr("Hẹn giờ") }, { value: "stopwatch", label: I18n.tr("Bấm giờ") }, { value: "alarms", label: I18n.tr("Báo thức") }]
        value: root.view
        onPicked: v => root.view = v
    }
    StopwatchAction { visible: root.view === "stopwatch"; Layout.fillWidth: true }

    CircularProgress {
        visible: root.view === "timer"
        Layout.alignment: Qt.AlignHCenter
        implicitWidth: 220
        implicitHeight: 220
        thickness: 12
        value: Countdown.total > 0 ? Countdown.remaining / Countdown.total : 0
        icon: "timer"
        label: Countdown.total > 0 ? Countdown.fmt(Countdown.remaining) : "0:00"
        sublabel: Countdown.total > 0 ? Countdown.label : I18n.tr("Chọn thời gian")
    }
    RowLayout {
        visible: root.view === "timer"
        Layout.alignment: Qt.AlignHCenter
        spacing: Theme.spacing.small
        IconButton { visible: Countdown.total > 0; icon: Countdown.running ? "pause" : "play_arrow"; type: "filled"; padding: 10; onClicked: Countdown.running ? Countdown.pause() : Countdown.resume() }
        IconButton { visible: Countdown.total > 0; icon: "stop"; type: "tonal"; padding: 10; onClicked: Countdown.stop() }
    }
    // Pomodoro (5.45): focus / short break, a long break every N rounds — minutes in Settings → General
    Chip {
        visible: root.view === "timer"
        Layout.alignment: Qt.AlignHCenter
        icon: "nutrition"
        text: Countdown.pomo ? I18n.tr("Bỏ qua pha này") : I18n.tr("Pomodoro %1 / %2 phút").arg(Countdown.pomoCfg.focus).arg(Countdown.pomoCfg.short)
        selected: Countdown.pomo !== null
        onClicked: Countdown.pomo ? Countdown.runPhase(Pomo.next(Countdown.pomo, Countdown.pomoCfg)) : Countdown.startPomodoro()
    }
    GridLayout {
        visible: root.view === "timer"
        Layout.alignment: Qt.AlignHCenter
        columns: 3
        columnSpacing: Theme.spacing.small
        rowSpacing: Theme.spacing.small
        Repeater {
            model: [1, 3, 5, 10, 15, 25, 30, 45, 60]
            Chip { required property int modelData; text: modelData + I18n.tr(" phút"); onClicked: Countdown.start(modelData * 60, modelData + I18n.tr(" phút")) }
        }
    }
    RowLayout {
        visible: root.view === "timer"
        Layout.alignment: Qt.AlignHCenter
        StyledRect {
            implicitWidth: 90; implicitHeight: 38; radius: Theme.rounding.full
            color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
            TextInput {
                id: custom
                anchors.fill: parent
                anchors.leftMargin: 14
                verticalAlignment: TextInput.AlignVCenter
                validator: IntValidator { bottom: 1; top: 1440 }
                color: Theme.colors.m3onSurface
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.normal
                onAccepted: if (parseInt(text) > 0) Countdown.start(parseInt(text) * 60, text + I18n.tr(" phút"))
            }
        }
        StyledText { text: I18n.tr("phút"); color: Theme.colors.m3onSurfaceVariant }
        Chip { text: I18n.tr("Bắt đầu"); selected: true; onClicked: if (parseInt(custom.text) > 0) Countdown.start(parseInt(custom.text) * 60, custom.text + I18n.tr(" phút")) }
    }
    ClockInput {
        visible: root.view === "timer"
        action: I18n.tr("Bắt đầu")
        onPicked: (minutes, clock) => Countdown.start(Math.round(minutes * 60), I18n.tr("Đến ") + clock)
    }
    AlarmList { visible: root.view === "alarms"; Layout.fillWidth: true }   // 6.14
}
