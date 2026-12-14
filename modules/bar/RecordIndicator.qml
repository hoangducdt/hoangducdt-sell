import QtQuick
import QtQuick.Layouts
import Quickshell
import qs.theme
import qs.services
import qs.components

// While recording: a red "mm:ss" chip (click = stop) and, shown beside it, the buttons pause / resume
// (5.75, gsr only: the clock stands still and the chip turns tonal), stop and discard. While the replay
// buffer runs (5.42) one chip stays (the screen is being captured: always shown) as "replay N s";
// click saves the last seconds.
GridLayout {
    id: root
    readonly property bool shown: Recorder.recording || Recorder.replaying
    readonly property bool vertical: Theme.barVerticalFor(QsWindow.window?.screen?.name ?? "")
    property int secs: 0
    visible: shown
    flow: vertical ? GridLayout.TopToBottom : GridLayout.LeftToRight
    rowSpacing: Theme.spacing.small
    columnSpacing: Theme.spacing.small

    function tick(): void { root.secs = Math.round(Recorder.elapsedMs() / 1000); }
    Connections { target: Recorder; function onPausedChanged() { root.tick(); } }
    Timer { running: Recorder.recording && !Recorder.paused; interval: 1000; repeat: true; triggeredOnStart: true; onTriggered: root.tick() }

    BarChip {
        icon: Recorder.recording ? (Recorder.paused ? "pause_circle" : "radio_button_checked") : "replay"
        text: Recorder.recording ? Math.floor(root.secs / 60) + ":" + String(root.secs % 60).padStart(2, "0") : Recorder.replaySeconds + "s"
        active: true
        color: Recorder.recording ? (Recorder.paused ? Theme.colors.m3secondary : Theme.colors.m3error) : Theme.colors.m3tertiary
        onClicked: Recorder.recording ? Recorder.stop() : Recorder.saveReplay()
    }
    BarChip {
        visible: Recorder.recording && Recorder.canPause
        icon: Recorder.paused ? "play_arrow" : "pause"
        onClicked: Recorder.togglePause()
    }
    BarChip {
        visible: Recorder.recording
        icon: "stop"
        onClicked: Recorder.stop()
    }
    BarChip {
        visible: Recorder.recording
        icon: "delete"
        onClicked: Recorder.discard()
    }
}
