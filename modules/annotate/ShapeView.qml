import QtQuick
import QtQuick.Shapes
import "../../lib/annotate.js" as A

// 6.134.1: one annotation shape (lib/annotate.js), drawn in the image's own pixels
Item {
    id: root
    property var shape: null
    property Item src: null              // the picture (blur reads it)
    property real imgW: 0
    property real imgH: 0
    readonly property string kind: shape?.kind ?? ""
    readonly property color col: shape?.color ?? "red"
    readonly property real w: shape?.width ?? 3
    readonly property var head: kind === "arrow" ? A.arrowHead(shape.x1, shape.y1, shape.x2, shape.y2, w) : []
    // (the line stops inside the head: its square end never shows past the tip)
    // (bindings settle in any order while the list of shapes changes: undo / redo)
    readonly property bool hasHead: kind === "arrow" && !!shape && head.length === 2
    readonly property real stopX: hasHead ? (head[0].x + head[1].x) / 2 : 0
    readonly property real stopY: hasHead ? (head[0].y + head[1].y) / 2 : 0

    Shape {
        visible: root.kind === "arrow" || root.kind === "box" || root.kind === "pen"
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            strokeColor: root.col
            strokeWidth: root.w
            fillColor: "transparent"
            capStyle: ShapePath.RoundCap
            joinStyle: ShapePath.RoundJoin
            PathPolyline {
                path: {
                    const s = root.shape;
                    if (!s) return [];
                    if (root.hasHead) return [Qt.point(s.x1, s.y1), Qt.point(root.stopX, root.stopY)];
                    if (root.kind === "box") return [Qt.point(s.x1, s.y1), Qt.point(s.x2, s.y1), Qt.point(s.x2, s.y2), Qt.point(s.x1, s.y2), Qt.point(s.x1, s.y1)];
                    if (root.kind === "pen") { const out = []; for (let i = 0; i + 1 < s.points.length; i += 2) out.push(Qt.point(s.points[i], s.points[i + 1])); return out; }
                    return [];
                }
            }
        }
        ShapePath {
            strokeWidth: -1
            fillColor: root.hasHead ? root.col : "transparent"
            PathPolyline {
                path: root.hasHead ? [Qt.point(root.shape.x2, root.shape.y2), Qt.point(root.head[0].x, root.head[0].y), Qt.point(root.head[1].x, root.head[1].y), Qt.point(root.shape.x2, root.shape.y2)] : []
            }
        }
    }
    // 6.134.2: blur — the picture under the region drawn from a texture of a few big cells, unsmoothed
    ShaderEffectSource {
        readonly property var r: root.kind === "blur" ? A.rectOf(root.shape, root.imgW, root.imgH) : ({ x: 0, y: 0, w: 0, h: 0 })
        readonly property var g: A.pixelGrid(r.w, r.h)
        visible: root.kind === "blur" && r.w > 0 && r.h > 0
        x: r.x; y: r.y; width: r.w; height: r.h
        sourceItem: visible ? root.src : null
        sourceRect: Qt.rect(r.x, r.y, r.w, r.h)
        textureSize: Qt.size(g.w, g.h)
        smooth: false
    }
    Text {
        visible: root.kind === "text"
        x: root.shape?.x1 ?? 0
        y: (root.shape?.y1 ?? 0) - font.pixelSize / 2
        text: root.shape?.text ?? ""
        textFormat: Text.PlainText
        color: root.col
        font.pixelSize: root.shape?.size ?? 28
        font.weight: Font.Bold
        // (an outline in the opposite tone: readable on any background)
        style: Text.Outline
        styleColor: Qt.colorEqual(root.col, "#000000") ? "white" : "black"
    }
}
