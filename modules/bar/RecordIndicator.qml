import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components

// While recording: one red chip — "mm:ss" (click = stop) and, in the same chip, the buttons pause /
// resume (5.75, gsr only: the clock stands still and the chip turns tonal), stop and discard. While the
// replay buffer runs (5.42) the chip stays (the screen is being captured: always shown) as "replay N s";
// click saves the last seconds.
StyledRect {
    id: root
    readonly property bool shown: Recorder.recording || Recorder.replaying
    readonly property string barScreen: QsWindow.window?.screen?.name ?? ""
    readonly property var barS: Theme.barFor(barScreen)
    readonly property bool vertical: Theme.barVerticalFor(barScreen)
    readonly property real thick: barS.height - Theme.padding.normal
    readonly property color tint: !Recorder.recording ? Theme.colors.m3onTertiary : Recorder.paused ? Theme.colors.m3onSecondary : Theme.colors.m3onError
    property int secs: 0

    visible: shown
    implicitWidth: vertical ? thick : row.implicitWidth + Theme.padding.small
    implicitHeight: vertical ? row.implicitHeight + Theme.padding.small : thick
    radius: vertical ? Math.min(width, height) / 2 : Theme.rounding.full
    color: !Recorder.recording ? Theme.colors.m3tertiary : Recorder.paused ? Theme.colors.m3secondary : Theme.colors.m3error

    function tick(): void { root.secs = Math.round(Recorder.elapsedMs() / 1000); }
    Connections { target: Recorder; function onPausedChanged() { root.tick(); } }
    Timer { running: Recorder.recording && !Recorder.paused; interval: 1000; repeat: true; triggeredOnStart: true; onTriggered: root.tick() }

    GridLayout {
        id: row
        anchors.centerIn: parent
        flow: root.vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
        rows: root.vertical ? -1 : 1
        columns: root.vertical ? 1 : -1
        rowSpacing: 0
        columnSpacing: 0

        BarChip {
            Layout.alignment: Qt.AlignCenter
            active: true
            color: "transparent"          // (the chip around it is the background)
            foreground: root.tint
            icon: Recorder.recording ? (Recorder.paused ? "pause_circle" : "radio_button_checked") : "replay"
            text: Recorder.recording ? Math.floor(root.secs / 60) + ":" + String(root.secs % 60).padStart(2, "0") : Recorder.replaySeconds + "s"
            onClicked: Recorder.recording ? Recorder.stop() : Recorder.saveReplay()
        }
        ChipAction {
            Layout.alignment: Qt.AlignCenter
            visible: Recorder.recording && Recorder.canPause
            size: root.thick - 2; iconSize: root.barS.iconSize; tint: root.tint
            icon: Recorder.paused ? "play_arrow" : "pause"
            tooltip: Recorder.paused ? I18n.tr("Quay tiếp") : I18n.tr("Tạm dừng quay")
            onClicked: Recorder.togglePause()
        }
        ChipAction {
            Layout.alignment: Qt.AlignCenter
            visible: Recorder.recording
            size: root.thick - 2; iconSize: root.barS.iconSize; tint: root.tint
            icon: "stop"
            tooltip: I18n.tr("Dừng quay")
            onClicked: Recorder.stop()
        }
        ChipAction {
            Layout.alignment: Qt.AlignCenter
            visible: Recorder.recording
            size: root.thick - 2; iconSize: root.barS.iconSize; tint: root.tint
            icon: "delete"
            tooltip: I18n.tr("Huỷ bản ghi")
            onClicked: Recorder.discard()
        }
    }
}
