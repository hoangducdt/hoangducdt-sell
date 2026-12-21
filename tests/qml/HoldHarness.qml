import QtQuick
import QtQuick.Window
import "../../components"

Window {
    id: w
    property var log: []
    QtObject {
        id: svc
        function acquire(): void { w.log = w.log.concat(["acquire"]); }
        function release(): void { w.log = w.log.concat(["release"]); }
    }
    property bool flag: true
    Component { id: holdC; Hold { service: svc; want: w.flag } }
    Component.onCompleted: {
        const h = holdC.createObject(w);
        flag = true;
        flag = false;
        flag = false;
        flag = true;
        h.destroy();
        Qt.callLater(() => { console.log("LOG " + JSON.stringify(w.log)); Qt.quit(); });
    }
}
