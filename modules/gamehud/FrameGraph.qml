import QtQuick
import QtQuick.Shapes
import qs.theme

// The last frametimes (µs, oldest first) as a line: higher = slower. Scaled to the slowest frame
// shown (at least 20 ms, so a steady game is a flat line low in the box).
Item {
    id: root
    property var values: []
    property color color: Theme.colors.m3primary
    property real lineWidth: 1.5

    readonly property real ceil: Math.max(20000, Math.max.apply(null, values.length ? values : [0]) * 1.1)
    readonly property var points: {
        const v = values, n = v.length, out = [];
        for (let i = 0; i < n; i++)
            out.push(Qt.point(n > 1 ? i / (n - 1) * width : 0, height - Math.min(1, v[i] / ceil) * (height - lineWidth) - lineWidth / 2));
        return out;
    }
    Shape {
        anchors.fill: parent
        visible: root.values.length > 1
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            strokeColor: root.color
            strokeWidth: root.lineWidth
            fillColor: "transparent"
            joinStyle: ShapePath.RoundJoin
            PathPolyline { path: root.points }
        }
    }
}
