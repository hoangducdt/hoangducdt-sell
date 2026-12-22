pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import qs.config
import "../lib/inputtest.js" as T
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property int testers: 0
    readonly property bool wanted: testers > 0 || (Config.get("osd.enabled", true) && Config.get("osd.mouseDpi", true))
    property var last: T.DPI0
    signal line(string text)
    signal changed()

    property bool on: true
    Process {
        running: root.wanted && root.on
        stdinEnabled: true
        command: Proc.guarded(["python3", "-I", Quickshell.shellDir + "/scripts/mouse-dpi.py"])
        stdout: SplitParser {
            onRead: text => {
                const was = root.last.count;
                root.last = T.dpi(root.last, text);
                root.line(text);
                if (root.last.count > was) root.changed();
            }
        }
    }
    Connections {
        target: Gamepads
        function onDevicesChanged() { root.on = false; again.restart(); }
    }
    Timer { id: again; interval: 300; onTriggered: root.on = true }
}
