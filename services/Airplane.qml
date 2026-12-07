pragma Singleton
import QtQuick
import Quickshell
import Quickshell.Io
import "../lib/rfkill.js" as Rf
import "../lib/proc.js" as Proc

// Airplane mode: every radio (Wi-Fi, Bluetooth…) blocked with rfkill. Read when Quick settings
// opens (refresh), and after a switch; nothing runs otherwise.
Singleton {
    id: root

    property var state: ({ radios: 0, airplane: false, hard: 0 })
    readonly property bool available: state.radios > 0
    readonly property bool active: state.airplane
    readonly property bool busy: setter.running

    function refresh(): void { if (!reader.running) reader.running = true; }
    function toggle(): void {
        if (setter.running || !available) return;
        setter.command = Rf.toggleArgv(active);
        setter.running = true;
    }

    Process {
        id: reader
        command: Proc.run(["rfkill", "-J"])
        stdout: StdioCollector { onStreamFinished: root.state = Rf.parse(text) }
    }
    Process {
        id: setter
        onExited: root.refresh()
    }
}
