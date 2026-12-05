import QtQuick
import qs.theme
import "../lib/orbit.js" as Orbit

// One stroke of a WaveRing: painted once, then turned on the render thread (a turned wave reads
// as a flowing one).
Canvas {
    id: c
    required property Item ring
    property real phase: 0
    property real amp: ring.amplitude
    property real alpha: ring.strokeOpacity
    property real w: ring.lineWidth
    property int turn: ring.duration
    anchors.fill: parent
    antialiasing: true
    renderStrategy: Canvas.Cooperative
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()
    onPaint: {
        const ctx = getContext("2d");
        ctx.reset();
        const pts = Orbit.wavePoints(width / 2, height / 2, ring.radius, amp, ring.waves, phase, Math.max(48, ring.waves * 12));
        ctx.beginPath();
        pts.forEach((p, i) => i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
        ctx.closePath();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = w;
        ctx.strokeStyle = ring.color;
        ctx.stroke();
    }
    RotationAnimator on rotation {
        from: 0; to: c.turn > 0 ? 360 : -360
        duration: Math.abs(c.turn)
        loops: Animation.Infinite
        running: ring.running && ring.visible && !Theme.performance
    }
}
