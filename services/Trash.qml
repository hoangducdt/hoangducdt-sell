pragma Singleton
import QtQuick
import Quickshell
import qs.config
import qs.components
import "../lib/trash.js" as T

Singleton {
    id: root

    readonly property alias count: can.count
    readonly property alias error: can.error
    readonly property alias busy: can.busy
    readonly property int autoDays: Math.max(0, Math.min(365, Config.get("trash.autoDays", 0)))
    property bool purgeAfterLoad: false

    function open(): void { Quickshell.execDetached([Quickshell.shellPath("scripts/app.sh"), "files", T.ADDRESS]); }
    function showList(): void { ShellState.settingsPage = "Chung › Thùng rác"; ShellState.settingsOpen = true; }
    function empty(): void { can.empty(); }
    function purgeOld(): void {
        if (autoDays <= 0) return;
        purgeAfterLoad = true;
        can.load();
    }
    onAutoDaysChanged: purgeOld()
    Component.onCompleted: purgeOld()

    TrashCan {
        id: can
        onListed: {
            if (!root.purgeAfterLoad) return;
            root.purgeAfterLoad = false;
            purge(T.expired(entries, Date.now(), root.autoDays));
        }
    }
    Timer {
        interval: 86400000
        repeat: true
        running: root.autoDays > 0
        onTriggered: root.purgeOld()
    }
}
