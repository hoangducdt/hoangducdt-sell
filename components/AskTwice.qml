import QtQuick
import "../lib/asktwice.js" as A

Item {
    id: root

    property bool shown: true
    property var subject
    property bool on: false
    property double at: 0

    visible: false
    onShownChanged: on = false
    onSubjectChanged: on = false

    function press(): bool {
        const r = A.press({ on, at }, Date.now());
        on = r.on;
        at = r.at;
        return r.go;
    }
    Timer { interval: A.HOLD_MS; running: root.on; onTriggered: root.on = false }
}
