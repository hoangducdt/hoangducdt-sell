import QtQuick
import QtQuick.Shapes
import QtQuick.Effects
import Quickshell
import qs.theme
import qs.services
import "../lib/edgeshape.js" as Edge

// A drawer attached to the screen frame. Fill the hosting full-screen window with it.
// edges: e.g. ["top"], ["top","right"], ["bottom"], ["right"]. It slides out from `from`
// (default: first edge), emerging from behind the frame, and keeps concave corners where it
// meets the frame.
Item {
    id: root

    property var edges: ["top"]
    property string from: edges[0]
    property string align: "center"        // cross-axis: start | center | end | at
    property real at: 0                    // align "at": centre of the panel on the cross axis (clamped)
    property bool open: false
    property real panelWidth: 400
    property real panelHeight: 300
    property real padding: Theme.padding.large
    property real progress: open ? 1 : 0
    property bool useInsets: true          // false when the hosting window is already placed
    // Extra room on the `from` edge: the panel grows out of something standing there (the dock's
    // menus sprout from the dock's outer edge, joined to it like a drawer to the bar)
    property real lift: 0
    // false: the host draws the panel's surface itself (a dock menu merged with the dock draws one
    // outline for both — modules/dock/DockMerge.qml)
    property bool drawShape: true
    // Floating pill instead of an edge-attached drawer (e.g. the dock in frameless styles):
    // kept `floatMargin` away from the edge, fully rounded, same surface as the bar pills.
    property bool floating: false
    property real floatMargin: Theme.bar.margin
    property real floatRadius: Theme.rounding.extraLarge
    property real borderOpacity: Theme.border.width > 0 ? Theme.border.opacity : 0
    property bool floatShadow: false
    // Panel surface (defaults to the frame colour, which follows the theme's transparency).
    property color fillColor: Theme.frameColor
    readonly property bool shown: open || progress > 0.001
    readonly property alias panel: panel
    default property alias content: inner.data

    readonly property var e: ({ top: edges.includes("top"), right: edges.includes("right"), bottom: edges.includes("bottom"), left: edges.includes("left") })
    property real r: Theme.panelRadius   // corner + concave ear radius (attached panels)

    // Attachment insets of the hosting screen (frame inner edge, or the bare screen edge when
    // the bar floats) and the clearance left for a floating bar on the attached edges.
    readonly property string screenName: QsWindow.window?.screen?.name ?? ""
    readonly property var insets: Theme.attachFor(screenName)
    readonly property var clearance: Theme.clearanceFor(screenName)
    readonly property real clearTop: e.top ? clearance.top : 0
    readonly property real clearBottom: e.bottom ? clearance.bottom : 0
    readonly property real clearLeft: e.left ? clearance.left : 0
    readonly property real clearRight: e.right ? clearance.right : 0
    anchors.fill: parent
    anchors.topMargin: (useInsets ? insets.top : 0) + (from === "top" ? lift : 0)
    anchors.bottomMargin: (useInsets ? insets.bottom : 0) + (from === "bottom" ? lift : 0)
    anchors.leftMargin: (useInsets ? insets.left : 0) + (from === "left" ? lift : 0)
    anchors.rightMargin: (useInsets ? insets.right : 0) + (from === "right" ? lift : 0)
    clip: true

    // easeSlide: plain ease-out slide (no overshoot) for small strips like the dock
    property bool easeSlide: false
    Behavior on progress { Anim { kind: root.easeSlide ? "standard" : "spatial" } }

    // ── Liquid merge with the floating bar (frameless styles, drawers hanging from the top) ──
    // The drawer and every bar pill group it overlaps become one shape: the groups' strips are
    // pulled up to the screen edge and joined to the drawer with rounded fillets.
    readonly property bool merging: !Theme.frameOn && e.top && useInsets && clearTop > 0
    readonly property string mergeKey: "edge-" + Math.random().toString(36).slice(2)
    readonly property real stripDepth: clearTop * Math.min(1, progress * 2)
    readonly property var mergeSpans: {
        if (!merging || !shown) return [];
        const x0 = panel.x, x1 = panel.x + panel.width;
        const out = [{ x0: x0, x1: x1, d: panel.y + panel.height }];
        const g = ShellState.barGroups;
        for (const k in g) {
            const b = g[k];
            if (b.screen === screenName && b.x0 < x1 && b.x1 > x0) out.push({ x0: b.x0, x1: b.x1, d: stripDepth });
        }
        return out;
    }
    function publishSpan(): void {
        // full: the drawer reaches the bottom edge (the dock on that screen steps aside)
        // The *open* geometry (static), published while the panel is on screen: updating it per
        // animation frame made the bar and dock re-evaluate every frame (janky slides), and
        // dropping it on close made the dock pop back while the drawer was still sliding out.
        ShellState.setDrawerSpan(mergeKey, merging && shown ? { screen: screenName, x0: panel.openX, x1: panel.openX + panel.baseW, full: e.bottom } : null);
    }
    onShownChanged: publishSpan()
    onMergingChanged: publishSpan()
    Component.onDestruction: ShellState.setDrawerSpan(mergeKey, null)
    Connections { target: panel; function onOpenXChanged() { root.publishSpan(); } function onBaseWChanged() { root.publishSpan(); } }

    // Blur region matching the drawn shape: square corners where the panel meets its edge plus
    // the concave ears (each an r×r square minus the circle its arc is cut from). A plain rounded
    // rect left unblurred slivers at the attached corners, where a visualiser behind showed
    // through sharp. Built on items inside the panel, so it follows the panel wherever it is.
    readonly property var pieces: Edge.blurPieces(panel.width, panel.height, r, e)
    readonly property real floatR: Math.min(panel.height / 2, floatRadius)
    // merged with the bar: the drawn skyline (drawer + bar groups, ears and fillets) — its own blur;
    // the panels used to add a plain rect for the strips, which blurred past the rounded corners and
    // left the ears sharp (two visible parts)
    readonly property Region mergeBlur: SkylineBlur { pieces: root.mergeSpans.length ? Edge.skylineBlur(root.mergeSpans, root.width, root.height, root.r) : [] }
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
        anchors.fill: parent
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            fillColor: Theme.frameColor
            strokeWidth: -1
            PathSvg { path: root.mergeSpans.length ? Edge.skylinePath(root.mergeSpans, root.width, root.height, root.r) : "" }
        }
    }

    // offset: where this axis starts on screen (`at` is in screen coordinates)
    function crossPos(total: real, size: real, offset: real): real {
        if (align === "start") return r;
        if (align === "end") return total - size - r;
        if (align === "at") return Math.max(r, Math.min(total - size - r, at - offset - size / 2));
        return (total - size) / 2;
    }

    Item {
        id: panel

        // the pointer over an open panel keeps a hover-opened panel up (ShellState.hoverOpen)
        HoverHandler {
            id: panelHoverH
            enabled: root.open
            onHoveredChanged: ShellState.panelHover(hovered)
        }
        Component.onDestruction: if (panelHoverH.hovered) ShellState.panelHover(false)
        // A press anywhere inside keeps a hover-opened panel open. On top of the content, but it
        // lets the press through (accepted = false) — a slider underneath still gets it.
        MouseArea {
            anchors.fill: parent
            z: 1000
            enabled: root.open && ShellState.openedByHover
            acceptedButtons: Qt.AllButtons
            onPressed: m => { ShellState.openedByHover = false; m.accepted = false; }
        }

        readonly property real fm: root.floating ? root.floatMargin : 0
        // positions from the base size (without the bounce stretch, which depends on them)
        readonly property real baseW: Math.min(root.width, root.panelWidth + root.clearLeft + root.clearRight)
        readonly property real baseH: Math.min(root.height, root.panelHeight + root.clearTop + root.clearBottom)
        readonly property real openX: root.e.left ? fm : root.e.right ? root.width - baseW - fm : root.crossPos(root.width, baseW, root.useInsets ? root.insets.left : 0)
        readonly property real openY: root.e.top ? fm : root.e.bottom ? root.height - baseH - fm : root.crossPos(root.height, baseH, root.useInsets ? root.insets.top : 0)
        readonly property real closedX: root.from === "left" ? -baseW - root.r - 2 : root.from === "right" ? root.width + root.r + 2 : openX
        readonly property real closedY: root.from === "top" ? -baseH - root.r - 2 : root.from === "bottom" ? root.height + root.r + 2 : openY

        // The bounce (progress > 1) never moves the panel past its open position — that would lift
        // the attached side off the screen edge (a gap, then a jump back). Instead the panel
        // stretches by the overshoot on its free side while the attached side stays put.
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
        // ear geometry for blurShape (no drawing)
        PanelEar { id: ear0; ear: root.floating ? null : root.pieces.ears[0] ?? null; rr: Math.min(root.r, panel.width / 2, panel.height / 2) }
        PanelEar { id: ear1; ear: root.floating ? null : root.pieces.ears[1] ?? null; rr: Math.min(root.r, panel.width / 2, panel.height / 2) }
        MouseArea { anchors.fill: parent } // swallow clicks so the window's close-catcher doesn't fire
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
