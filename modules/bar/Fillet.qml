import QtQuick
import QtQuick.Shapes

// Concave corner joining an edge-attached bar group to the screen edge (the "edge" style).
// Drawn for a top bar before the group (square minus a quarter disc), then mapped to the
// other edges / the far side with a matrix, so one path covers all eight cases.
Item {
    id: root
    property string edge: "top"   // the bar's edge
    property bool after: false    // the fillet on the far side of the group (right / below)
    property real r: 12
    property color color: "black"

    width: r
    height: r
    // the circle the arc is cut from (centre (0, r) before the matrix), for a blur region: the
    // fillet is its r×r square minus this circle (modules/bar/GroupBlur.qml)
    readonly property Item circle: circ
    Item { id: circ; x: -root.r; y: 0; width: root.r * 2; height: root.r * 2 }
    // (x, y) → matrix for this edge/side; r×r box maps onto itself
    readonly property var m: {
        const r = root.r;
        switch (edge + (after ? "+" : "-")) {
        case "top+": return [-1, 0, r, 0, 1, 0];
        case "bottom-": return [1, 0, 0, 0, -1, r];
        case "bottom+": return [-1, 0, r, 0, -1, r];
        case "left-": return [0, 1, 0, 1, 0, 0];
        case "left+": return [0, 1, 0, -1, 0, r];
        case "right-": return [0, -1, r, 1, 0, 0];
        case "right+": return [0, -1, r, -1, 0, r];
        default: return [1, 0, 0, 0, 1, 0];
        }
    }
    transform: Matrix4x4 {
        matrix: Qt.matrix4x4(root.m[0], root.m[1], 0, root.m[2],
                             root.m[3], root.m[4], 0, root.m[5],
                             0, 0, 1, 0,
                             0, 0, 0, 1)
    }
    Shape {
        anchors.fill: parent
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            fillColor: root.color
            strokeWidth: -1
            startX: 0; startY: 0
            PathLine { x: root.r; y: 0 }
            PathLine { x: root.r; y: root.r }
            PathArc { x: 0; y: 0; radiusX: root.r; radiusY: root.r; direction: PathArc.Counterclockwise }
        }
    }
}
