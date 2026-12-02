import QtQuick
import qs.theme
import qs.services
import qs.components

// Red "REC mm:ss" chip while recording; click to stop.
BarChip {
    id: chip
    readonly property bool shown: Recorder.recording
    property int secs: 0
    visible: shown
    icon: "radio_button_checked"
    text: Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0")
    active: true
    color: Theme.colors.m3error
    onClicked: Recorder.stop()
    Timer { running: Recorder.recording; interval: 1000; repeat: true; triggeredOnStart: true; onTriggered: chip.secs = Math.round((Date.now() - Recorder.startedAt) / 1000) }
}
