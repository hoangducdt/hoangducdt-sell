import QtQuick

// 6.136: when a window preview shows (DockWindows, bar/BarWindows) — shared by both. Asked for (`req`),
// it stays while the pointer is on what asked (`iconIn`) or on the preview (`cardIn`); crossing
// between them, or a short slip off, keeps it 280 ms, then `expired()`. It slides in once every
// picture is in (`thumbs`: items with `ready`) or after 350 ms — never a picture of itself.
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
