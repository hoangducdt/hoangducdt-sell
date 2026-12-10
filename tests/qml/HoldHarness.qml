import QtQuick
import QtQuick.Window
import "../../components"

// tests/hold.test.js: drives components/Hold.qml with a fake service and prints the call log.
Window {
    id: w
    property var log: []
    QtObject {
        id: svc
        function acquire(): void { w.log = w.log.concat(["acquire"]); }
        function release(): void { w.log = w.log.concat(["release"]); }
    }
    property bool flag: true                       // already wanted at creation
    Component { id: holdC; Hold { service: svc; want: w.flag } }
    Component.onCompleted: {
        const h = holdC.createObject(w);           // → acquire (synced at creation)
        flag = true;                               // no change → nothing
        flag = false;                              // → release
        flag = false;
        flag = true;                               // → acquire
        h.destroy();                               // → release (held when it goes)
        Qt.callLater(() => { console.log("LOG " + JSON.stringify(w.log)); Qt.quit(); });
    }
}
