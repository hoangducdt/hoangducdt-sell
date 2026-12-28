import QtQuick
import qs.theme
import qs.components
import "../../../lib/pdf.js" as P

Item {
    id: root

    required property var reader
    property var pages: []
    property real zoom: 1
    property string fit: "width"
    property int rot: 0
    property bool dark: false
    property var texts: ({})
    property var selection: null
    property var hits: []
    property int hitCount: 0
    property int hitAt: -1
    property bool holding: false
    property var place: ({ page: 0, part: 0 })

    readonly property real unit: zoom * P.UNIT
    readonly property var spots: P.layout(pages, unit, rot)
    readonly property real wide: Math.max(width, spots.width + P.GAP * 2)
    readonly property int slots: P.slotsFor(pages, unit, rot, height)
    readonly property var seen: P.shown(spots, scrollY, height)
    readonly property int first: Math.max(0, seen.first - 1)
    readonly property int current: pages.length ? P.pageAt(spots.tops, Math.max(scrollY + height * 0.4, scrollY >= low && low > 0 ? spots.height : 0)) : 0
    readonly property alias scrollY: flick.contentY
    readonly property alias scrollX: flick.contentX
    readonly property real low: Math.max(0, spots.height - height)
    signal linked(var link)
    signal pointed(var link)
    signal menuAsked(real x, real y)
    signal touched()

    function leftOf(page: int): real { return (wide - P.turned(pages[page], rot)[0] * unit) / 2; }
    function hitsOn(page: int, count: int): var {
        const out = [];
        for (let i = 0; i < count; i++) if (hits[i].page === page) out.push({ index: i, boxes: hits[i].boxes });
        return out;
    }
    function scrollTo(x: real, y: real): void {
        flick.cancelFlick();
        flick.contentX = Math.max(0, Math.min(wide - width, x));
        flick.contentY = Math.max(0, Math.min(low, y));
    }
    function scrollBy(dx: real, dy: real): void { scrollTo(scrollX + dx, scrollY + dy); }
    function mark(): void {
        if (holding || !pages.length) return;
        const p = P.pageAt(spots.tops, scrollY + P.GAP);
        place = { page: p, part: Math.max(0, Math.min(1, (scrollY + P.GAP - spots.tops[p]) / spots.heights[p])) };
    }
    function settle(at: var): void {
        if (!pages.length) return;
        const p = Math.min(at.page, pages.length - 1);
        scrollTo((wide - width) / 2, spots.tops[p] + at.part * spots.heights[p] - P.GAP);
        mark();
    }
    function change(work: var): void {
        const at = place;
        holding = true;
        work();
        if (fit !== "free") zoom = P.fitZoom(fit, pages, at.page, rot, width, height);
        holding = false;
        settle(at);
    }
    function setFit(f: string): void { change(() => fit = f); }
    function setRot(r: int): void { change(() => rot = (r + 360) % 360); }
    function zoomTo(z: real, ax: real, ay: real): void {
        if (!pages.length) return;
        const p = P.pageAt(spots.tops, scrollY + ay), fx = (scrollX + ax - leftOf(p)) / unit, fy = (scrollY + ay - spots.tops[p]) / unit;
        holding = true;
        fit = "free";
        zoom = P.clampZoom(z);
        holding = false;
        scrollTo(leftOf(p) + fx * unit - ax, spots.tops[p] + fy * unit - ay);
        mark();
    }
    function toPage(page: int, y: real): void {
        if (!pages.length) return;
        const p = Math.max(0, Math.min(pages.length - 1, page)), t = P.turn(0, y || 0, pages[p], rot);
        scrollTo(scrollX, spots.tops[p] - P.GAP + (rot === 0 ? t[1] * unit : 0));
    }
    function reveal(page: int, box: var): void {
        const c = P.turn((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, pages[page], rot);
        const x = leftOf(page) + c[0] * unit, y = spots.tops[page] + c[1] * unit;
        const away = y < scrollY + 40 || y > scrollY + height - 40;
        scrollTo(x < scrollX + 20 || x > scrollX + width - 20 ? x - width / 2 : scrollX, away ? y - height / 3 : scrollY);
    }
    function spot(mx: real, my: real): var {
        if (!pages.length) return null;
        const p = P.pageAt(spots.tops, scrollY + my), at = P.unturn((scrollX + mx - leftOf(p)) / unit, (scrollY + my - spots.tops[p]) / unit, pages[p], rot);
        return { page: p, x: at[0], y: at[1], words: texts[p] ?? null };
    }
    function caret(mx: real, my: real): var { const s = spot(mx, my); return s && s.words ? [s.page, P.caretAt(s.words.rects, s.x, s.y)] : null; }

    clip: true
    onScrollYChanged: mark()
    onWidthChanged: resized.restart()
    onHeightChanged: resized.restart()
    Timer { id: resized; interval: 1; onTriggered: root.change(() => {}) }

    Flickable {
        id: flick
        anchors.fill: parent
        contentWidth: root.wide
        contentHeight: Math.max(height, root.spots.height)
        boundsBehavior: Flickable.StopAtBounds
        maximumFlickVelocity: 12000
    }
    Repeater { model: root.slots; PdfPage { required property int index; slot: index; desk: root } }

    MouseArea {
        id: mouse
        property var origin: null
        property var from: null
        property var hover: null
        anchors.fill: parent
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton | Qt.RightButton
        cursorShape: from ? Qt.ClosedHandCursor : hover ? Qt.PointingHandCursor : inText ? Qt.IBeamCursor : Qt.ArrowCursor
        property bool inText: false
        property bool edging: false
        onPressed: m => {
            root.touched();
            if (m.button === Qt.RightButton) { root.menuAsked(m.x, m.y); return; }
            if (m.button === Qt.MiddleButton) { from = [root.scrollX + m.x, root.scrollY + m.y]; return; }
            const c = root.caret(m.x, m.y);
            origin = (m.modifiers & Qt.ShiftModifier) && root.selection ? root.selection[0] : c;
            root.selection = origin && c ? [origin, c] : null;
        }
        onPositionChanged: m => {
            if (from) { root.scrollTo(from[0] - m.x, from[1] - m.y); return; }
            if (origin && (pressedButtons & Qt.LeftButton)) { extend(m.x, m.y); edging = m.y < 20 || m.y > height - 20; return; }
            const s = root.spot(m.x, m.y), l = s && s.words ? P.linkAt(s.words.links, s.x, s.y) : null;
            inText = !!s && !!s.words && P.over(s.words.rects, s.x, s.y);
            if (l !== hover) { hover = l; root.pointed(l); }
        }
        onReleased: m => {
            edging = false;
            if (from) { from = null; return; }
            if (m.button !== Qt.LeftButton) return;
            const s = root.selection, still = !s || (s[0][0] === s[1][0] && s[0][1] === s[1][1]);
            if (still) root.selection = null;
            if (still && hover) root.linked(hover);
            origin = null;
        }
        onDoubleClicked: m => {
            const c = root.spot(m.x, m.y);
            if (!c || !c.words || !P.over(c.words.rects, c.x, c.y)) return;
            const w = P.wordAt(c.words.breaks, c.words.chars, P.nearest(c.words.rects, c.x, c.y));
            root.selection = [[c.page, w[0]], [c.page, w[1]]];
            origin = null;
        }
        onExited: if (hover) { hover = null; root.pointed(null); }
        function extend(x: real, y: real): void { const c = root.caret(x, y); if (c && origin) root.selection = [origin, c]; }
        Timer { interval: 30; repeat: true; running: mouse.edging && mouse.pressed; onTriggered: { root.scrollBy(0, mouse.mouseY < 20 ? -18 : 18); mouse.extend(mouse.mouseX, mouse.mouseY); } }
    }
    SmoothWheel { view: flick; acceptedModifiers: Qt.NoModifier }
    WheelHandler {
        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
        acceptedModifiers: Qt.ControlModifier
        onWheel: e => root.zoomTo(root.zoom * Math.pow(1.0015, e.angleDelta.y || e.pixelDelta.y * 4), e.x, e.y)
    }
    WheelHandler {
        acceptedDevices: PointerDevice.Mouse | PointerDevice.TouchPad
        acceptedModifiers: Qt.ShiftModifier
        onWheel: e => root.scrollBy(-(e.pixelDelta.y || e.pixelDelta.x || (e.angleDelta.y || e.angleDelta.x)), 0)
    }
    PinchHandler { target: null; property real start: 1; onActiveChanged: if (active) start = root.zoom; onActiveScaleChanged: if (active) root.zoomTo(start * activeScale, centroid.position.x, centroid.position.y) }

    StyledRect {
        visible: root.low > 0
        anchors { right: parent.right; rightMargin: 3 }
        width: grip.containsMouse || grip.pressed ? 10 : 6
        height: Math.max(36, root.height * root.height / Math.max(1, root.spots.height))
        y: root.low > 0 ? root.scrollY / root.low * (root.height - height) : 0
        radius: width / 2
        color: Qt.alpha(Theme.colors.m3onSurface, grip.pressed ? 0.6 : 0.35)
        MouseArea {
            id: grip
            property real grab: 0
            anchors { fill: parent; leftMargin: -6; rightMargin: -3 }
            hoverEnabled: true
            onPressed: m => grab = m.y
            onPositionChanged: m => { if (pressed) root.scrollTo(root.scrollX, (parent.y + m.y - grab) / Math.max(1, root.height - parent.height) * root.low); }
        }
    }
}
