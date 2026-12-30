import QtQuick
import qs.theme
import "../lib/orbit.js" as Orbit

Canvas {
    id: root
    property var links: []
    property real cx: width / 2
    property real cy: height / 2
    property real cr: 75
    property bool running: true
    property color connectedColor: Theme.colors.m3tertiary
    property color pickedColor: Theme.colors.m3primary
    property real t: 0

    renderStrategy: Canvas.Cooperative
    readonly property bool live: running && visible && links.length > 0
    onLiveChanged: requestPaint()
    onLinksChanged: if (live) requestPaint()
    onCxChanged: if (live) requestPaint()
    onCyChanged: if (live) requestPaint()
    onCrChanged: if (live) requestPaint()
    Connections {
        target: Theme
        function onCalmChanged(): void { if (root.live) root.requestPaint(); }
    }
    Timer {
        interval: 40
        repeat: true
        running: root.live && !Theme.calm
        onTriggered: {
            root.t = (root.t + 40 / 1600) % 1;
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
            path(0, pts.length - 1);
            ctx.strokeStyle = Qt.alpha(col, 0.35); ctx.lineWidth = 2; ctx.stroke();
            if (Theme.calm) return;
            const head = Math.floor(((root.t + i * 0.27) % 1) * (pts.length + 8)) - 4;
            const a = Math.max(0, head - 7), b = Math.min(pts.length - 1, head);
            if (b <= a) return;
            path(a, b); ctx.strokeStyle = Qt.alpha(col, 0.25); ctx.lineWidth = 7; ctx.stroke();
            path(a, b); ctx.strokeStyle = Qt.lighter(col, 1.6); ctx.lineWidth = 2; ctx.stroke();
        });
    }
}
