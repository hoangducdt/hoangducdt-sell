import QtQuick
import Quickshell.Io

Process {
    id: proc
    property string input: ""
    property bool once: false
    signal done(int code)
    stdinEnabled: true
    onStarted: { write(input); stdinEnabled = false; }
    onExited: code => {
        proc.done(code);
        if (once) proc.destroy();
    }
}
