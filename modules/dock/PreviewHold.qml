import QtQuick

Item {
    id: root
    property var req: null
    property bool iconIn: false
    property bool cardIn: false
    property bool allowed: true
    property var thumbs: []
    signal expired()

    readonly property bool pointerIn: iconIn || cardIn
    onPointerInChanged: if (pointerIn) linger.stop(); else linger.restart()
    readonly property bool wanted: !!req && allowed && (pointerIn || linger.running)
    property bool waited: false
    onReqChanged: { waited = false; wait.restart(); }
    readonly property bool open: wanted && (waited || thumbs.every(t => t.ready))

    Timer { id: wait; interval: 350; onTriggered: root.waited = true }
    Timer { id: linger; interval: 280; onTriggered: if (!root.pointerIn) root.expired() }
}
