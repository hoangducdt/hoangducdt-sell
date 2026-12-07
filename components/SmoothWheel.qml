import QtQuick
import "../lib/wheel.js" as W

// Wheel / touchpad scrolling with momentum for a vertical Flickable / ListView: put it inside the
// view (`SmoothWheel { view: list }`). Each event adds to a velocity given to flick(), so the list
// coasts and slows down; at an edge (or with nothing to scroll) the event is left to the panel around.
WheelHandler {
    id: h
    required property Flickable view
    target: null
    property real scale: 10
    property real vel: 0
    property double last: 0

    acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
    onWheel: event => {
        const d = W.delta(event.pixelDelta.y, event.angleDelta.y);
        const max = Math.max(0, view.contentHeight + view.topMargin + view.bottomMargin - view.height);
        const pos = view.contentY - view.originY + view.topMargin;
        if (!view.interactive || !W.wants(pos, max, d)) { event.accepted = false; vel = 0; return; }
        const now = Date.now();
        vel = W.velocity(vel, last > 0 ? now - last : 1000, d, scale, view.maximumFlickVelocity);
        last = now;
        view.flick(0, vel);
        event.accepted = true;
    }
}
