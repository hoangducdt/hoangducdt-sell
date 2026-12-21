import QtQuick
import QtQuick.Shapes

Item {
    id: sc
    property real skew: 0
    property color fill: "transparent"
    property color borderColor: "transparent"
    property real borderWidth: 0
    default property alias content: inner.data
    property alias overlay: over.data

    readonly property real dx: skew * height
    readonly property real x0: Math.min(0, dx)
    readonly property real x1: width + Math.max(0, dx)
    function inShape(p: point): bool {
        if (p.y < 0 || p.y > height) return false;
        const off = dx * p.y / Math.max(1, height);
        return p.x >= off && p.x <= width + off;
    }

    Item {
        id: inner
        x: sc.x0; width: sc.x1 - sc.x0; height: sc.height
        visible: false
        layer.enabled: true
    }
    Shape {
        id: body
        x: sc.x0; width: sc.x1 - sc.x0; height: sc.height
        preferredRendererType: Shape.CurveRenderer
        readonly property real l: -sc.x0
        ShapePath {
            fillColor: sc.fill; strokeWidth: -1
            startX: body.l; startY: 0
            PathLine { x: body.l + sc.width; y: 0 }
            PathLine { x: body.l + sc.width + sc.dx; y: sc.height }
            PathLine { x: body.l + sc.dx; y: sc.height }
            PathLine { x: body.l; y: 0 }
        }
        ShapePath {
            fillItem: inner; strokeWidth: -1
            startX: body.l; startY: 0
            PathLine { x: body.l + sc.width; y: 0 }
            PathLine { x: body.l + sc.width + sc.dx; y: sc.height }
            PathLine { x: body.l + sc.dx; y: sc.height }
            PathLine { x: body.l; y: 0 }
        }
    }
    Shape {
        id: rim
        visible: sc.borderWidth > 0
        x: sc.x0; width: sc.x1 - sc.x0; height: sc.height
        preferredRendererType: Shape.CurveRenderer
        readonly property real l: -sc.x0
        readonly property real i: sc.borderWidth / 2
        readonly property real k: sc.dx / Math.max(1, sc.height)
        readonly property real s: i * Math.sqrt(1 + k * k)
        ShapePath {
            fillColor: "transparent"; strokeColor: sc.borderColor; strokeWidth: sc.borderWidth
            joinStyle: ShapePath.MiterJoin
            startX: rim.l + rim.k * rim.i + rim.s; startY: rim.i
            PathLine { x: rim.l + sc.width + rim.k * rim.i - rim.s; y: rim.i }
            PathLine { x: rim.l + sc.width + rim.k * (sc.height - rim.i) - rim.s; y: sc.height - rim.i }
            PathLine { x: rim.l + rim.k * (sc.height - rim.i) + rim.s; y: sc.height - rim.i }
            PathLine { x: rim.l + rim.k * rim.i + rim.s; y: rim.i }
        }
    }
    Item {
        id: over
        x: sc.x0; width: sc.x1 - sc.x0; height: sc.height
    }
}
