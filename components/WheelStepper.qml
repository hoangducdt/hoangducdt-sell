import QtQuick

// Turns wheel/touchpad deltas into discrete steps (120 units each). Ignores horizontal scroll.
WheelHandler {
    id: root

    property real acc: 0
    signal step(int direction) // +1 up, -1 down

    acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
    onWheel: e => {
        if (e.angleDelta.y === 0) return;
        acc += e.angleDelta.y;
        while (Math.abs(acc) >= 120) {
            const d = acc > 0 ? 1 : -1;
            acc -= d * 120;
            root.step(d);
        }
    }
}
