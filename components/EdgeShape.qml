import QtQuick
import QtQuick.Shapes
import qs.theme
import "../lib/edgeshape.js" as Edge

// Panel background whose attached edges flow into the screen frame with concave ears.
Shape {
    id: root

    property var edges: ({})
    property real radius: Theme.panelRadius
    property color fill: Theme.frameColor

    preferredRendererType: Shape.CurveRenderer
    ShapePath {
        fillColor: root.fill
        strokeWidth: -1
        PathSvg { path: Edge.path(root.width, root.height, root.radius, root.edges) }
    }
}
