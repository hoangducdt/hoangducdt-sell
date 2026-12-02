import QtQuick
import QtQuick.Shapes
import qs.theme

// An orbit's path: a circle of round dots — a dashed stroke with round caps and (almost) zero-length
// dashes, drawn as geometry by Shape (no Canvas texture: one not yet painted left a see-through
// hole in the panel the size of the ring for a few frames). Centre it on the orbit; `radius` is
// the ring's.
Shape {
    id: root
    property real radius: Math.min(width, height) / 2 - 2
    property color color: Qt.alpha(Theme.colors.m3outlineVariant, 0.8)
    property real dot: 2.2                // dot diameter, px
    property real gap: 7                  // space between dots, px
    width: radius * 2 + dot * 2
    height: width
    preferredRendererType: Shape.CurveRenderer
    ShapePath {
        strokeColor: root.color
        strokeWidth: root.dot
        fillColor: "transparent"
        capStyle: ShapePath.RoundCap
        strokeStyle: ShapePath.DashLine
        // dash lengths are in stroke widths: a dot (≈0) then the gap
        dashPattern: [0.01, (root.gap + root.dot) / root.dot]
        PathAngleArc {
            centerX: root.width / 2; centerY: root.height / 2
            radiusX: root.radius; radiusY: root.radius
            startAngle: 0; sweepAngle: 360
        }
    }
}
