import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components

StyledRect {
    id: root
    readonly property bool shown: Recorder.recording || Recorder.replaying
    readonly property string barScreen: QsWindow.window?.screen?.name ?? ""
    readonly property var barS: Theme.barFor(barScreen)
    readonly property bool vertical: Theme.barVerticalFor(barScreen)
    readonly property real thick: barS.height - Theme.padding.normal
    readonly property color tint: !Recorder.recording ? Theme.colors.m3onTertiary : Recorder.paused ? Theme.colors.m3onSecondary : Theme.colors.m3onError
    readonly property int lead: Recorder.recording ? Theme.padding.small : 0
    property int secs: 0

    visible: shown
    implicitWidth: vertical ? thick : row.implicitWidth + lead
    implicitHeight: vertical ? row.implicitHeight + lead : thick
    radius: vertical ? Math.min(width, height) / 2 : Theme.rounding.full
    color: !Recorder.recording ? Theme.colors.m3tertiary : Recorder.paused ? Theme.colors.m3secondary : Theme.colors.m3error

    readonly property string clock: {
        const m = String(Math.floor(secs / 60)), s = String(secs % 60).padStart(2, "0");
        return vertical ? m.padStart(2, "0") + "\n" + s : m + ":" + s;
    }

    function tick(): void { root.secs = Math.round(Recorder.elapsedMs() / 1000); }
    Connections { target: Recorder; function onPausedChanged() { root.tick(); } }
    Timer { running: Recorder.recording && !Recorder.paused; interval: 1000; repeat: true; triggeredOnStart: true; onTriggered: root.tick() }

    GridLayout {
        id: row
        anchors.centerIn: parent
        anchors.horizontalCenterOffset: root.vertical ? 0 : root.lead / 2
        anchors.verticalCenterOffset: root.vertical ? root.lead / 2 : 0
        flow: root.vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
        columns: root.vertical ? 1 : Math.max(1, children.length)
        rowSpacing: 2
        columnSpacing: 2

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
            confirm: I18n.tr("Bấm lần nữa để xoá bản đang quay")
            subject: Recorder.lastFile
            onClicked: Recorder.discard()
        }
        BarChip {
            Layout.alignment: Qt.AlignCenter
            active: true
            color: "transparent"
            foreground: root.tint
            interactive: !Recorder.recording
            icon: Recorder.recording ? "" : "replay"
            text: Recorder.recording ? root.clock : Recorder.replaySeconds + "s"
            onClicked: Recorder.saveReplay()
        }
    }
}
