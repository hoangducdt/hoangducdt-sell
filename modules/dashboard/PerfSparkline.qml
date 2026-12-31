import QtQuick
import qs.theme

Canvas {
    id: root

    property var seriesA: []
    property var seriesB: []
    property color colorA: Theme.colors.m3primary
    property color colorB: Theme.colors.m3tertiary
    property real maxVal: 100
    property bool fillA: true

    onSeriesAChanged: requestPaint()
    onSeriesBChanged: requestPaint()
    onColorAChanged: requestPaint()
    onColorBChanged: requestPaint()
    onMaxValChanged: requestPaint()
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()

    onPaint: {
        const ctx = getContext("2d");
        ctx.reset();
        if (width <= 2 || height <= 2) return;
        const a = Array.isArray(seriesA) ? seriesA : [];
        const b = Array.isArray(seriesB) ? seriesB : [];
        let top = maxVal;
        if (top <= 0) {
            top = 1;
            for (let i = 0; i < a.length; i++) if (a[i] > top) top = a[i];
            for (let i = 0; i < b.length; i++) if (b[i] > top) top = b[i];
        }
        const drawLine = (pts, col, doFill) => {
            if (!pts.length) return;
            const n = Math.max(2, pts.length);
            const step = width / (n - 1);
            ctx.beginPath();
            for (let i = 0; i < pts.length; i++) {
                const x = pts.length === 1 ? width : i * step;
                const ratio = Math.max(0, Math.min(1, (Number(pts[i]) || 0) / top));
                const y = height - ratio * (height - 3) - 1.5;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.5;
            ctx.lineJoin = "round";
            ctx.lineCap = "round";
            ctx.stroke();
            if (doFill && pts.length > 1) {
                ctx.lineTo((pts.length - 1) * step, height);
                ctx.lineTo(0, height);
                ctx.closePath();
                ctx.save();
                ctx.globalAlpha = 0.16;
                ctx.fillStyle = col;
                ctx.fill();
                ctx.restore();
            }
        };
        drawLine(b, colorB, false);
        drawLine(a, colorA, fillA);
    }
}
