import QtQuick
import QtQuick.Shapes
import "../lib/sparkline.js" as G

// 6.43: a small graph of 0..1 samples — a line or bars, newest on the right (lib/sparkline.js).
// Used by the bar's resources module and custom modules (6.43.1).
Item {
    id: root
    property var series: []
    property string kind: "line"     // line | bar
    property color color: "white"
    property int samples: 20
    visible: series.length > 0
    Shape {
        anchors.fill: parent
        visible: root.kind === "line"
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            strokeColor: root.color; strokeWidth: 1.5; fillColor: "transparent"
            capStyle: ShapePath.RoundCap; joinStyle: ShapePath.RoundJoin
            PathPolyline { path: root.kind === "line" ? G.linePoints(root.series, root.width, root.height - 1, root.samples).map(q => Qt.point(q.x, q.y + 0.5)) : [] }
        }
    }
    Repeater {
        model: root.kind === "bar" ? G.bars(root.series, root.width, root.height, root.samples, 1) : []
        Rectangle {
            required property var modelData
            x: modelData.x; y: root.height - modelData.h
            width: modelData.w; height: modelData.h
            radius: Math.min(1, width / 2)
            color: root.color
        }
    }
}
