import QtQuick
import QtQuick.Shapes

// Content cut to a parallelogram with antialiased edges: the top edge is the item's top, the bottom
// edge shifted by skew × height (skew < 0: leaning right, as the wallpaper picker's cards).
// A sheared item with `clip: true` is cut by the stencil buffer — all or nothing per pixel, so the
// slanted edges came out as stairs (5.71). Here the curve renderer draws the shape and fills it with
// the content's texture (ShapePath.fillItem), and strokes the border on the same path: smooth edges.
// The content is not sheared: put it in this item; it covers x0 … x1 (wider than the item when skewed).
// It is only drawn through the shape (hidden itself, so it takes no input): controls go in `overlay`.
Item {
    id: sc
    property real skew: 0
    property color fill: "transparent"          // under the content (while an image loads)
    property color borderColor: "transparent"
    property real borderWidth: 0
    default property alias content: inner.data
    // what is drawn upright on top and takes input (buttons, badges, a MouseArea): same box as the content
    property alias overlay: over.data

    readonly property real dx: skew * height             // the bottom edge's shift
    readonly property real x0: Math.min(0, dx)           // the shape's left / right in this item
    readonly property real x1: width + Math.max(0, dx)
    // the parallelogram (for a MouseArea's containmentMask: point in this item's coordinates)
    function inShape(p: point): bool {
        if (p.y < 0 || p.y > height) return false;
        const off = dx * p.y / Math.max(1, height);
        return p.x >= off && p.x <= width + off;
    }

    // the content, drawn only through the shape below (a layer: its texture fills the shape)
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
        // (the corners, in the shape's own coordinates)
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
    // the border, inside the shape: the path inset by half its width (perpendicular to each edge)
    Shape {
        id: rim
        visible: sc.borderWidth > 0
        x: sc.x0; width: sc.x1 - sc.x0; height: sc.height
        preferredRendererType: Shape.CurveRenderer
        readonly property real l: -sc.x0
        readonly property real i: sc.borderWidth / 2
        readonly property real k: sc.dx / Math.max(1, sc.height)        // x shift per px of height
        readonly property real s: i * Math.sqrt(1 + k * k)               // horizontal inset of a slanted edge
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
