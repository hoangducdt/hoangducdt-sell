import QtQuick
import qs.theme
import qs.services
import "../lib/segments.js" as S

Item {
    id: root

    property bool active: true
    readonly property bool want: visible && active
    Hold { service: Cava; want: root.want }

    property string style: "bars"
    property int bands: 0
    property bool peak: false
    property color color: Theme.colors.m3primary
    function shifted(c: color, dh: real): color {
        return Qt.hsla((c.hslHue + dh + 1) % 1, Math.max(0.55, c.hslSaturation), Math.min(0.75, Math.max(0.55, c.hslLightness)), 1);
    }
    property color color2: shifted(color, 0.16)
    property color color3: shifted(color, -0.14)
    function bandColor(t: real): color {
        const m = S.bandMix(t), cs = [color, color2, color3], a = cs[m.a], b = cs[m.b];
        return Qt.rgba(a.r + (b.r - a.r) * m.f, a.g + (b.g - a.g) * m.f, a.b + (b.b - a.b) * m.f, 1);
    }
    property real fade: 0.85
    property real baseAlpha: 0.9
    property real gap: 0.45
    property real smoothing: 60
    property int fps: 30
    property bool showWhenIdle: false
    property real idleLevel: 0.04
    property real gamma: 0.6
    property real ringInner: 0.7

    property var display: []
    readonly property int drawn: S.visBands(bands, Cava.values.length, width)
    readonly property var raw: (drawn > 0 ? S.downsample(Cava.values, drawn, peak) : Cava.values).map(v => Math.pow(Math.max(0, Math.min(1, v)), gamma))
    readonly property var target: raw.length ? raw : display.length ? display.map(() => 0)
        : showWhenIdle ? Array(bands > 0 ? bands : 32).fill(0) : []
    property bool settled: false
    onTargetChanged: if (!S.sameValues(target, display)) settled = false
    readonly property bool audible: target.some(v => v > 0.02)

    opacity: audible || showWhenIdle ? 1 : 0
    Behavior on opacity { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(400 * Theme.animScale); easing.type: Easing.OutCubic } }

    FrameAnimation {
        running: root.want && !root.settled
        property var pace: ({ acc: 0 })
        onTriggered: {
            const p = S.paced(pace, frameTime * 1000, root.fps);
            pace = p;
            if (!p.due) return;
            const next = S.smoothTowards(root.display, root.target, p.dt, root.smoothing);
            let moved = next.length !== root.display.length;
            for (let i = 0; !moved && i < next.length; i++) if (next[i] !== root.display[i]) moved = true;
            if (moved) { root.display = next; canvas.requestPaint(); }
            else root.settled = true;
        }
    }

    Canvas {
        id: canvas
        anchors.fill: parent
        renderStrategy: Canvas.Cooperative
        onWidthChanged: requestPaint()
        onHeightChanged: requestPaint()

        function rr(ctx, x, y, w, h): void {
            const r = Math.min(w / 2, h / 2);
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.arcTo(x + w, y, x + w, y + h, r);
            ctx.arcTo(x + w, y + h, x, y + h, r);
            ctx.arcTo(x, y + h, x, y, r);
            ctx.arcTo(x, y, x + w, y, r);
            ctx.closePath();
            ctx.fill();
        }

        onPaint: {
            const ctx = getContext("2d");
            ctx.reset();
            const vals = root.display;
            const n = vals.length;
            if (!n || width <= 0 || height <= 0) return;
            const floor = root.showWhenIdle ? root.idleLevel : 0;

            if (root.style === "ring") {
                const cx = width / 2, cy = height / 2, R = Math.min(cx, cy);
                const r0 = R * root.ringInner, room = R - r0;
                const total = n * 2;
                const bw = Math.max(1.5, 2 * Math.PI * r0 / total * (1 - root.gap));
                ctx.lineCap = "round";
                ctx.lineWidth = bw;
                for (let k = 0; k < total; k++) {
                    const i = k < n ? k : total - 1 - k;
                    const v = Math.max(floor, Math.min(1, vals[i] || 0));
                    const a = Math.PI / 2 + (k + 0.5) / total * 2 * Math.PI;
                    const len = Math.max(bw * 0.5, v * (room - bw / 2));
                    const c = Math.cos(a), s2 = Math.sin(a);
                    const col = root.bandColor(k / total);
                    const x0 = cx + c * (r0 + bw / 2), y0 = cy + s2 * (r0 + bw / 2);
                    const x1 = cx + c * (r0 + bw / 2 + len), y1 = cy + s2 * (r0 + bw / 2 + len);
                    const g = ctx.createLinearGradient(x0, y0, x1, y1);
                    g.addColorStop(0, Qt.alpha(col, root.baseAlpha));
                    g.addColorStop(1, Qt.alpha(col, root.baseAlpha * (1 - root.fade * v)));
                    ctx.strokeStyle = g;
                    ctx.beginPath();
                    ctx.moveTo(x0, y0);
                    ctx.lineTo(x1, y1);
                    ctx.stroke();
                }
                return;
            }
            if (root.style === "wave") {
                const pts = S.wavePoints(vals.map(v => Math.max(floor * 2, v)), width, height, 0);
                const mid = height / 2;
                const g = ctx.createLinearGradient(0, 0, width, 0);
                g.addColorStop(0, Qt.alpha(root.color, 0.25));
                g.addColorStop(0.5, Qt.alpha(root.color2, 0.95));
                g.addColorStop(1, Qt.alpha(root.color, 0.25));
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.moveTo(0, mid);
                for (let i = 0; i < pts.length - 1; i++)
                    ctx.quadraticCurveTo(pts[i].x, mid - pts[i].h, (pts[i].x + pts[i + 1].x) / 2, mid - (pts[i].h + pts[i + 1].h) / 2);
                ctx.lineTo(width, mid);
                for (let i = pts.length - 1; i > 0; i--)
                    ctx.quadraticCurveTo(pts[i].x, mid + pts[i].h, (pts[i].x + pts[i - 1].x) / 2, mid + (pts[i].h + pts[i - 1].h) / 2);
                ctx.closePath();
                ctx.fill();
                return;
            }

            const step = width / n;
            const bw = Math.max(1.5, step * (1 - root.gap));
            const centered = root.style === "centered";
            for (let i = 0; i < n; i++) {
                const v = Math.max(floor, Math.min(1, vals[i] || 0));
                const h = Math.max(bw, v * height);
                rr(ctx, i * step + (step - bw) / 2, centered ? (height - h) / 2 : height - h, bw, h);
            }
            ctx.globalCompositeOperation = "source-in";
            const gx = ctx.createLinearGradient(0, 0, width, 0);
            gx.addColorStop(0, root.color);
            gx.addColorStop(0.35, root.color2);
            gx.addColorStop(0.65, root.color3);
            gx.addColorStop(1, root.color);
            ctx.fillStyle = gx;
            ctx.fillRect(0, 0, width, height);
            ctx.globalCompositeOperation = "destination-in";
            const gy = ctx.createLinearGradient(0, height, 0, 0);
            if (centered) {
                gy.addColorStop(0, Qt.rgba(0, 0, 0, root.baseAlpha * (1 - root.fade)));
                gy.addColorStop(0.5, Qt.rgba(0, 0, 0, root.baseAlpha));
                gy.addColorStop(1, Qt.rgba(0, 0, 0, root.baseAlpha * (1 - root.fade)));
            } else {
                gy.addColorStop(0, Qt.rgba(0, 0, 0, root.baseAlpha));
                gy.addColorStop(1, Qt.rgba(0, 0, 0, root.baseAlpha * (1 - root.fade)));
            }
            ctx.fillStyle = gy;
            ctx.fillRect(0, 0, width, height);
            ctx.globalCompositeOperation = "source-over";
        }
    }
}
