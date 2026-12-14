import QtQuick
import qs.theme
import qs.services
import qs.components

// Red "REC mm:ss" chip while recording; click to stop, right click to pause / resume (5.75, gsr only:
// the clock stands still and the chip turns tonal with a pause icon). While the replay buffer runs (5.42) the chip
// stays (the screen is being captured: always shown) as "replay N s"; click saves the last seconds.
BarChip {
    id: chip
    readonly property bool shown: Recorder.recording || Recorder.replaying
    property int secs: 0
    visible: shown
    icon: Recorder.recording ? (Recorder.paused ? "pause_circle" : "radio_button_checked") : "replay"
    text: Recorder.recording ? Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0") : Recorder.replaySeconds + "s"
    active: true
    color: Recorder.recording ? (Recorder.paused ? Theme.colors.m3secondary : Theme.colors.m3error) : Theme.colors.m3tertiary
    onClicked: m => {
        if (!Recorder.recording) Recorder.saveReplay();
        else if (m.button === Qt.RightButton) Recorder.togglePause();
        else Recorder.stop();
    }
    function tick(): void { chip.secs = Math.round(Recorder.elapsedMs() / 1000); }
    Connections { target: Recorder; function onPausedChanged() { chip.tick(); } }
    Timer { running: Recorder.recording && !Recorder.paused; interval: 1000; repeat: true; triggeredOnStart: true; onTriggered: chip.tick() }
}
