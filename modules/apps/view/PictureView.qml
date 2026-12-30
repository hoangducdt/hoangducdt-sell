import QtQuick
import qs.theme
import qs.services
import qs.components
import "../../../lib/viewer.js" as V

Item {
    id: root

    property string file: ""
    property real dpr: 1
    property int turnBy: 0
    property bool fitted: true
    property bool awake: true
    property var pos: ({ scale: 1, x: 0, y: 0 })
    readonly property Item picture: loader.item
    readonly property int status: picture?.status ?? Image.Null
    readonly property bool ready: status === Image.Ready
    readonly property size pixels: ready ? Qt.size(picture.implicitWidth, picture.implicitHeight) : Qt.size(0, 0)
    readonly property var box: V.turned(pixels.width, pixels.height, turnBy)
    readonly property real fitTo: V.fitScale(box.w, box.h, width, height, V.vector(file) ? V.MAX_SCALE : 1 / dpr)
    readonly property int percent: V.percent(pos.scale, dpr)
    signal stepped(int delta)
    signal toggled

    clip: true

    function place(p: var): void { pos = V.clampPan(p, box.w, box.h, width, height); }
    function fit(): void { fitted = true; pos = { scale: fitTo, x: 0, y: 0 }; }
    function zoomTo(scale: real, cx: real, cy: real): void {
        if (!ready) return;
        fitted = false;
        place(V.zoomAt(pos, V.clampScale(scale, fitTo), cx, cy));
    }
    function zoomBy(k: real): void { zoomTo(pos.scale * k, 0, 0); }
    function actual(): void { zoomTo(1 / dpr, 0, 0); }
    function turn(by: int): void { turnBy = (turnBy + by + 360) % 360; if (!fitted) place(pos); }
    onFitToChanged: if (fitted) fit(); else place(pos)
    onFileChanged: { turnBy = 0; fit(); }

    Loader {
        id: loader
        x: (root.width - width) / 2 + root.pos.x
        y: (root.height - height) / 2 + root.pos.y
        scale: root.pos.scale
        rotation: root.turnBy
        active: root.file !== ""
        sourceComponent: V.moves(root.file) ? moving : V.vector(root.file) ? drawn : still
    }
    Component {
        id: still
        Image {
            source: V.uriOf(root.file)
            asynchronous: true
            autoTransform: true
            cache: false
            mipmap: true
        }
    }
    Component {
        id: drawn
        Image {
            source: V.uriOf(root.file)
            sourceSize.height: 2160
            asynchronous: true
            cache: false
            mipmap: true
        }
    }
    Component {
        id: moving
        AnimatedImage {
            source: V.uriOf(root.file)
            playing: root.awake
            asynchronous: true
            autoTransform: true
            cache: false
            mipmap: true
        }
    }

    StyledText {
        anchors.centerIn: parent
        visible: root.file !== "" && root.status === Image.Error
        text: I18n.tr("Không mở được ảnh này")
        color: Theme.colors.m3error
    }

    MouseArea {
        id: drag
        property point from
        property var start: null
        anchors.fill: parent
        cursorShape: pressed && !root.fitted ? Qt.ClosedHandCursor : Qt.ArrowCursor
        onPressed: m => { from = Qt.point(m.x, m.y); start = root.pos; }
        onPositionChanged: m => { if (start) root.place({ scale: root.pos.scale, x: start.x + m.x - from.x, y: start.y + m.y - from.y }); }
        onReleased: start = null
        onDoubleClicked: root.toggled()
        onWheel: w => {
            const d = w.angleDelta.y || w.angleDelta.x;
            if (d) root.zoomTo(root.pos.scale * Math.pow(V.STEP, d / 120), w.x - width / 2, w.y - height / 2);
        }
    }
    PinchHandler {
        property real from: 1
        target: null
        onActiveChanged: if (active) from = root.pos.scale
        onActiveScaleChanged: if (active) root.zoomTo(from * activeScale, centroid.position.x - root.width / 2, centroid.position.y - root.height / 2)
    }
}
