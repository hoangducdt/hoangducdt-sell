import QtQuick

// Keeps a shared service running while `want` is true: service.acquire() once when it turns true,
// service.release() once when it turns false or this goes away — always balanced (Weather, Lyrics,
// Cava count their users and stop polling / reading at zero).
//   Hold { service: Weather; want: root.visible && root.active }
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
