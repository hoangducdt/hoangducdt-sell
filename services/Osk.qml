pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/osk.js" as O
import "../lib/proc.js" as Proc

Singleton {
    id: root

    property bool open: false
    property bool available: false
    property var mods: O.initial()
    property var sink: null
    property real panelHeight: 0
    property string panelOutput: ""

    function toggle(): void { open = !open; if (!open) mods = O.initial(); }
    function press(key: var): void {
        const argv = sink ? null : O.argv(key, mods);
        if (sink) sink(key, mods);
        mods = O.press(mods, key);
        if (argv && available) Quickshell.execDetached(argv);
    }

    function check(): void { probe.running = true; }
    Process {
        id: probe
        running: true
        command: Proc.haveArgv(["wtype"])
        stdout: StdioCollector { onStreamFinished: root.available = !!Proc.present(text).wtype }
    }
}
