import QtQuick
import QtQuick.Shapes
import qs.theme

Shape {
    id: root
    property real radius: Math.min(width, height) / 2 - 2
    property color color: Qt.alpha(Theme.colors.m3outlineVariant, 0.8)
    property real dot: 2.2
    property real gap: 7
    width: radius * 2 + dot * 2
    height: width
    preferredRendererType: Shape.CurveRenderer
    ShapePath {
        strokeColor: root.color
        strokeWidth: root.dot
        fillColor: "transparent"
        capStyle: ShapePath.RoundCap
        strokeStyle: ShapePath.DashLine
        dashPattern: [0.01, (root.gap + root.dot) / root.dot]
        PathAngleArc {
            centerX: root.width / 2; centerY: root.height / 2
            radiusX: root.radius; radiusY: root.radius
            startAngle: 0; sweepAngle: 360
        }
    }
}
