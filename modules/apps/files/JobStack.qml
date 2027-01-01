import QtQuick
import Quickshell
import qs.theme

Flickable {
    id: root

    required property var jobs
    property string home: ""
    property bool wanted: true
    property int chosen: -1
    property bool showSpeed: false
    readonly property int lead: jobs.ids.indexOf(chosen) >= 0 ? chosen : jobs.ids.length ? jobs.ids[0] : -1

    readonly property bool shown: cards.height > 0
    contentHeight: cards.height
    interactive: contentHeight > height
    clip: interactive

    Column {
        id: cards
        width: parent.width
        spacing: Theme.spacing.small
        Repeater {
            model: ScriptModel { values: root.jobs.ids }
            Item {
                id: slot
                required property int modelData
                property bool due: false
                visible: due
                width: cards.width
                height: card.height
                Timer { interval: 500; running: true; onTriggered: slot.due = true }
                JobCard {
                    id: card
                    width: parent.width
                    jobs: root.jobs
                    jobId: slot.modelData
                    home: root.home
                    open: root.wanted && root.lead === slot.modelData
                    showSpeed: root.showSpeed
                    onSpeedToggled: root.showSpeed = !root.showSpeed
                    onToggled: {
                        if (open) { root.wanted = false; return; }
                        root.chosen = slot.modelData;
                        root.wanted = true;
                    }
                }
            }
        }
    }
}
