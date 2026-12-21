import QtQuick
import QtQuick.Shapes
import QtQuick.Effects
import Quickshell
import qs.theme
import qs.services
import "../lib/edgeshape.js" as Edge
import "../lib/dock.js" as DockJs

Item {
    id: root

    property var edges: ["top"]
    property string from: edges[0]
    property string align: "center"
    property real at: 0
    property bool open: false
    property real panelWidth: 400
    property real panelHeight: 300
    property real padding: Theme.padding.large
    property real progress: open ? 1 : 0
    property bool useInsets: true
    property real lift: 0
    property bool drawShape: true
    property bool clearBar: true
    property bool floating: false
    property real floatMargin: Theme.bar.margin
    property real floatRadius: Theme.rounding.extraLarge
    property real borderOpacity: Theme.border.width > 0 ? Theme.border.opacity : 0
    property bool floatShadow: false
    property color fillColor: Theme.frameColor
    readonly property bool shown: open || progress > 0.001
    readonly property alias panel: panel
    default property alias content: inner.data

    readonly property var e: ({ top: edges.includes("top"), right: edges.includes("right"), bottom: edges.includes("bottom"), left: edges.includes("left") })
    property real r: Theme.panelRadius

    readonly property string screenName: QsWindow.window?.screen?.name ?? ""
    readonly property var insets: Theme.attachFor(screenName)
    readonly property var clearance: Theme.clearanceFor(screenName)
    readonly property real clearTop: e.top ? clearance.top : 0
    readonly property real clearBottom: e.bottom && clearBar ? clearance.bottom : 0
    readonly property real clearLeft: e.left ? clearance.left : 0
    readonly property real clearRight: e.right ? clearance.right : 0
    anchors.fill: parent
    anchors.topMargin: (useInsets ? insets.top : 0) + (from === "top" ? lift : 0)
    anchors.bottomMargin: (useInsets ? insets.bottom : 0) + (from === "bottom" ? lift : 0)
    anchors.leftMargin: (useInsets ? insets.left : 0) + (from === "left" ? lift : 0)
    anchors.rightMargin: (useInsets ? insets.right : 0) + (from === "right" ? lift : 0)
    clip: true

    property bool easeSlide: false
    Behavior on progress { Anim { kind: root.easeSlide ? "standard" : "spatial" } }

    readonly property string mergeEdge: Theme.frameOn || !useInsets ? "" : e.top && clearTop > 0 ? "top" : e.bottom && clearBottom > 0 && !floating ? "bottom" : ""
    readonly property bool merging: mergeEdge !== ""
    readonly property string mergeKey: "edge-" + Math.random().toString(36).slice(2)
    readonly property real stripDepth: (mergeEdge === "bottom" ? clearBottom : clearTop) * Math.min(1, progress * 2)
    readonly property var mergeSpans: {
        if (!merging || !shown) return [];
        const x0 = panel.x, x1 = panel.x + panel.width;
        const out = [{ x0: x0, x1: x1, d: mergeEdge === "top" ? panel.y + panel.height : height - panel.y }];
        const g = ShellState.barGroups;
        for (const k in g) {
            const b = g[k];
            if (b.screen === screenName && b.x0 < x1 && b.x1 > x0) out.push({ x0: b.x0, x1: b.x1, d: stripDepth });
        }
        return out;
    }
    function publishSpan(): void {
        ShellState.setDrawerSpan(mergeKey, merging && shown ? { screen: screenName, x0: panel.openX, x1: panel.openX + panel.baseW, full: e.top && e.bottom } : null);
    }
    onShownChanged: publishSpan()
    onMergingChanged: publishSpan()
    Component.onDestruction: ShellState.setDrawerSpan(mergeKey, null)
    Connections { target: panel; function onOpenXChanged() { root.publishSpan(); } function onBaseWChanged() { root.publishSpan(); } }

    readonly property var pieces: Edge.blurPieces(panel.width, panel.height, r, e)
    readonly property real floatR: Math.min(panel.height / 2, floatRadius)
    readonly property Region mergeBlur: SkylineBlur { pieces: root.mergeSpans.length ? DockJs.edgePieces(Edge.skylineBlur(root.mergeSpans, root.width, root.height, root.r), root.mergeEdge, root.width, root.height, 0) : [] }
    readonly property Region blurShape: root.mergeSpans.length ? mergeBlur : panelBlur
    readonly property Region panelBlur: Region {
        item: root.panel
        topLeftRadius: root.floating ? root.floatR : root.pieces.radii.tl
        topRightRadius: root.floating ? root.floatR : root.pieces.radii.tr
        bottomRightRadius: root.floating ? root.floatR : root.pieces.radii.br
        bottomLeftRadius: root.floating ? root.floatR : root.pieces.radii.bl
        Region { item: ear0; Region { item: ear0.circle; shape: RegionShape.Ellipse; intersection: Intersection.Subtract } }
        Region { item: ear1; Region { item: ear1.circle; shape: RegionShape.Ellipse; intersection: Intersection.Subtract } }
    }

    Shape {
        visible: root.merging && root.shown
        width: root.width
        height: root.height
        preferredRendererType: Shape.CurveRenderer
        transform: Matrix4x4 {
            readonly property var m: DockJs.edgeMatrix(root.mergeEdge || "top", root.width, root.height, 0)
            matrix: Qt.matrix4x4(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], m[12], m[13], m[14], m[15])
        }
        ShapePath {
            fillColor: Theme.frameColor
            strokeWidth: -1
            PathSvg { path: root.mergeSpans.length ? Edge.skylinePath(root.mergeSpans, root.width, root.height, root.r) : "" }
        }
    }

    function crossPos(total: real, size: real, offset: real): real {
        if (align === "start") return r;
        if (align === "end") return total - size - r;
        if (align === "at") return Math.max(r, Math.min(total - size - r, at - offset - size / 2));
        return (total - size) / 2;
    }

    Item {
        id: panel

        HoverHandler {
            id: panelHoverH
            enabled: root.open
            onHoveredChanged: ShellState.panelHover(hovered)
        }
        Component.onDestruction: if (panelHoverH.hovered) ShellState.panelHover(false)
        MouseArea {
            anchors.fill: parent
            z: 1000
            enabled: root.open && ShellState.openedByHover
            acceptedButtons: Qt.AllButtons
            onPressed: m => { ShellState.openedByHover = false; m.accepted = false; }
        }

        readonly property real fm: root.floating ? root.floatMargin : 0
        readonly property real baseW: Math.min(root.width, root.panelWidth + root.clearLeft + root.clearRight)
        readonly property real baseH: Math.min(root.height, root.panelHeight + root.clearTop + root.clearBottom)
        readonly property real openX: root.e.left ? fm : root.e.right ? root.width - baseW - fm : root.crossPos(root.width, baseW, root.useInsets ? root.insets.left : 0)
        readonly property real openY: root.e.top ? fm : root.e.bottom ? root.height - baseH - fm : root.crossPos(root.height, baseH, root.useInsets ? root.insets.top : 0)
        readonly property real closedX: root.from === "left" ? -baseW - root.r - 2 : root.from === "right" ? root.width + root.r + 2 : openX
        readonly property real closedY: root.from === "top" ? -baseH - root.r - 2 : root.from === "bottom" ? root.height + root.r + 2 : openY

        readonly property real pos: Math.min(1, root.progress)
        readonly property bool horiz: root.from === "left" || root.from === "right"
        readonly property real over: Math.max(0, root.progress - 1) * (horiz ? Math.abs(openX - closedX) : Math.abs(openY - closedY))
        width: baseW + (horiz ? over : 0)
        height: baseH + (horiz ? 0 : over)
        x: closedX + (openX - closedX) * pos - (root.from === "right" ? over : 0)
        y: closedY + (openY - closedY) * pos - (root.from === "bottom" ? over : 0)

        StyledRect {
            visible: root.floating
            anchors.fill: parent
            radius: Math.min(height / 2, root.floatRadius)
            color: root.fillColor
            border.width: root.borderOpacity > 0 ? 1 : 0
            border.color: Qt.alpha(Theme.colors.m3onSurface, root.borderOpacity)
            layer.enabled: root.floatShadow
            layer.effect: MultiEffect { shadowEnabled: true; shadowColor: Qt.rgba(0, 0, 0, 0.35); shadowBlur: 0.8; shadowVerticalOffset: 3 }
        }
        EdgeShape {
            visible: !root.merging && !root.floating && root.drawShape
            width: parent.width
            height: parent.height
            edges: root.e
            radius: root.r
            fill: root.fillColor
        }
        PanelEar { id: ear0; ear: root.floating ? null : root.pieces.ears[0] ?? null; rr: Math.min(root.r, panel.width / 2, panel.height / 2) }
        PanelEar { id: ear1; ear: root.floating ? null : root.pieces.ears[1] ?? null; rr: Math.min(root.r, panel.width / 2, panel.height / 2) }
        MouseArea { anchors.fill: parent }
        Item {
            id: inner
            anchors.fill: parent
            anchors.margins: root.padding
            anchors.topMargin: root.padding + root.clearTop
            anchors.bottomMargin: root.padding + root.clearBottom
            anchors.leftMargin: root.padding + root.clearLeft
            anchors.rightMargin: root.padding + root.clearRight
        }
    }
}
