import QtQuick
import QtQuick.Shapes
import Quickshell
import qs.theme
import qs.services
import qs.components
import "../../lib/dock.js" as D
import "../../lib/edgeshape.js" as Edge

// A dock menu (DockMenu, DockPopup) merged with the dock, the way a drawer merges with the bar: the
// menu's window draws ONE outline — the dock and the menu, fillets where they meet, ears on the
// screen edge (lib/edgeshape.js skyline, turned onto the dock's edge: lib/dock.js) — and blurs that
// shape. The menu's window sits under the dock (layer Top; the dock goes Overlay meanwhile and drops
// its own surface — ShellState.dockMergedOn), so the dock's icons lie on this shape: no seam.
// Fill the menu's full-screen window with it; `panelCard` is the menu's EdgePanel (drawShape: false).
Item {
    id: root

    required property EdgePanel panelCard
    property string screenName: ShellState.panelScreen   // (a hover preview names its own: ShellState.winPreview)
    readonly property string edge: Theme.dockEdgeFor(screenName)
    readonly property bool vert: edge === "left" || edge === "right"
    readonly property real attach: panelCard.insets[edge] ?? 0          // the attach line (frame / screen edge)
    readonly property var dock: ShellState.dockSpans[screenName] ?? null
    property bool want: true                // the host may merge only sometimes (desktop menu: over the dock)
    readonly property bool active: want && panelCard.shown && !!dock && dock.shown && dock.edge === edge && dock.reach > 0
    readonly property real r: panelCard.r
    readonly property Item p: panelCard.panel
    // the menu as drawn, in screen coordinates: its span along the edge and how far out it reaches
    readonly property var menu: {
        const x = panelCard.x + p.x, y = panelCard.y + p.y;
        if (edge === "bottom") return { a0: x, a1: x + p.width, depth: height - y };
        if (edge === "top") return { a0: x, a1: x + p.width, depth: y + p.height };
        if (edge === "left") return { a0: y, a1: y + p.height, depth: x + p.width };
        return { a0: y, a1: y + p.height, depth: width - x };
    }
    readonly property var spans: active ? D.mergeSpans(dock, menu, attach) : []
    readonly property real alongLen: vert ? height : width
    readonly property real depthLen: vert ? width : height
    readonly property Region blur: SkylineBlur {
        pieces: root.spans.length ? D.edgePieces(Edge.skylineBlur(root.spans, root.alongLen, root.depthLen, root.r), root.edge, root.width, root.height, root.attach) : []
    }

    anchors.fill: parent
    readonly property string key: "dockmerge-" + Math.random().toString(36).slice(2)
    onActiveChanged: ShellState.setDockMerge(key, active ? screenName : "")
    Component.onDestruction: ShellState.setDockMerge(key, "")

    Shape {
        visible: root.active
        width: root.alongLen
        height: root.depthLen
        preferredRendererType: Shape.CurveRenderer
        transform: Matrix4x4 {
            readonly property var m: D.edgeMatrix(root.edge, root.width, root.height, root.attach)
            matrix: Qt.matrix4x4(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], m[12], m[13], m[14], m[15])
        }
        ShapePath {
            fillColor: Theme.frameColor
            strokeWidth: -1
            PathSvg { path: root.spans.length ? Edge.skylinePath(root.spans, root.alongLen, root.depthLen, root.r) : "" }
        }
    }
}
