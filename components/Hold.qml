import QtQuick

QtObject {
    property var service: null
    property bool want: false
    property bool held: false
    function sync(): void {
        if (!service) return;
        if (want && !held) { held = true; service.acquire(); }
        else if (!want && held) { held = false; service.release(); }
    }
    onWantChanged: sync()
    Component.onCompleted: sync()
    Component.onDestruction: if (held && service) service.release()
}
