pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/osk.js" as O
import "../lib/proc.js" as Proc

// 6.54: the on-screen keyboard's state — shown or not, the modifiers, and each key sent with
// wtype into the focused window (modules/osk/OskPanel.qml draws it). available: wtype is installed.
Singleton {
    id: root

    property bool open: false
    property bool available: false
    property var mods: O.initial()

    function toggle(): void { open = !open; if (!open) mods = O.initial(); }
    function press(key: var): void {
        const argv = O.argv(key, mods);
        mods = O.press(mods, key);
        if (argv && available) Quickshell.execDetached(argv);
    }

    Process {
        running: true
        command: Proc.haveArgv(["wtype"])
        stdout: StdioCollector { onStreamFinished: root.available = !!Proc.present(text).wtype }
    }
}
