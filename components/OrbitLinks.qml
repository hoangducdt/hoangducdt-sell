import QtQuick
import qs.theme
import "../lib/orbit.js" as Orbit

// Wavy lines from the core to the satellites that are connected / active (and the one picked),
// with a spark of lightning running along each — drawn under the circles (put it first, z below).
// links: [{ x, y, r, picked, color? }] satellite centres and radii; (cx, cy, cr) the core.
Canvas {
    id: root
    property var links: []
    property real cx: width / 2
    property real cy: height / 2
    property real cr: 75
    property bool running: true
    property color connectedColor: Theme.colors.m3tertiary
    property color pickedColor: Theme.colors.m3primary
    property real t: 0                    // the sparks' run, 0..1, looping

    renderStrategy: Canvas.Cooperative
    // Painted on a ~25 fps beat, not on every change: the links move with the orbit every frame,
    // and a full-area Canvas repainted at the display's rate cost a third of a core (re-audit R5#1).
    // The spark advances with the beat too.
    readonly property bool live: running && visible && links.length > 0
    onLiveChanged: requestPaint()
    Timer {
        interval: 40
        repeat: true
        running: root.live
        onTriggered: {
            if (!Theme.performance) root.t = (root.t + 40 / 1600) % 1;
            root.requestPaint();
        }
    }

    onPaint: {
        const ctx = getContext("2d");
        ctx.reset();
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        root.links.forEach((l, i) => {
            const pts = Orbit.linkPoints(root.cx, root.cy, root.cr + 4, l.x, l.y, l.r + 4, 4, 3, root.t * Math.PI * 2, 40);
            if (!pts.length) return;
            const col = l.picked ? root.pickedColor : (l.color ?? root.connectedColor);
            const path = (from, to) => { ctx.beginPath(); for (let k = from; k <= to; k++) k === from ? ctx.moveTo(pts[k][0], pts[k][1]) : ctx.lineTo(pts[k][0], pts[k][1]); };
            // the wire
            path(0, pts.length - 1);
            ctx.strokeStyle = Qt.alpha(col, 0.35); ctx.lineWidth = 2; ctx.stroke();
            if (Theme.performance) return;
            // the spark: a short bright piece running out from the core (each link a little later)
            const head = Math.floor(((root.t + i * 0.27) % 1) * (pts.length + 8)) - 4;
            const a = Math.max(0, head - 7), b = Math.min(pts.length - 1, head);
            if (b <= a) return;
            path(a, b); ctx.strokeStyle = Qt.alpha(col, 0.25); ctx.lineWidth = 7; ctx.stroke();
            path(a, b); ctx.strokeStyle = Qt.lighter(col, 1.6); ctx.lineWidth = 2; ctx.stroke();
        });
    }
}
