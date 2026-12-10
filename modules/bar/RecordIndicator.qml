import QtQuick
import qs.theme
import qs.services
import qs.components

// Red "REC mm:ss" chip while recording; click to stop. While the replay buffer runs (5.42) the chip
// stays (the screen is being captured: always shown) as "replay N s"; click saves the last seconds.
BarChip {
    id: chip
    readonly property bool shown: Recorder.recording || Recorder.replaying
    property int secs: 0
    visible: shown
    icon: Recorder.recording ? "radio_button_checked" : "replay"
    text: Recorder.recording ? Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0") : Recorder.replaySeconds + "s"
    active: true
    color: Recorder.recording ? Theme.colors.m3error : Theme.colors.m3tertiary
    onClicked: Recorder.recording ? Recorder.stop() : Recorder.saveReplay()
    Timer { running: Recorder.recording; interval: 1000; repeat: true; triggeredOnStart: true; onTriggered: chip.secs = Math.round((Date.now() - Recorder.startedAt) / 1000) }
}
