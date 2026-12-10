import QtQuick
import qs.theme
import "../../lib/dock.js" as D

// Mini screen with the dock at the bottom, in one dock style (lib/dock.js dockLook): floating
// (rounded, lifted off the edge), attached (on the edge, concave ears), flat (on the edge,
// square), glass (see-through with a border), compact (smaller). "auto" = what the theme picks.
Item {
    id: root
    property string kind: "auto"
    readonly property var look: D.dockLook(kind, Theme.frameOn)
    readonly property bool floating: look.floating
    readonly property real dw: width * 0.56 * look.scale
    readonly property real dh: Math.max(12, height * 0.2 * look.scale)
    readonly property real r: look.square ? 0 : Math.min(dh / 2, 7)
    readonly property real ear: look.square ? 0 : 5
    readonly property color fill: Qt.alpha(Theme.colors.m3surface, look.opacity >= 0 ? look.opacity : Theme.transparency.enabled ? 0.8 : 1)

    Rectangle {
        anchors.fill: parent
        radius: 6
        gradient: Gradient {
            GradientStop { position: 0; color: Qt.tint(Theme.colors.m3surfaceContainerHigh, Qt.alpha(Theme.colors.m3primary, 0.35)) }
            GradientStop { position: 1; color: Qt.tint(Theme.colors.m3surfaceContainer, Qt.alpha(Theme.colors.m3tertiary, 0.3)) }
        }
    }
    // floating: rounded pill above the edge
    Rectangle {
        visible: root.floating
        x: (parent.width - root.dw) / 2
        y: parent.height - root.dh - 5
        width: root.dw; height: root.dh
        radius: root.r
        color: root.fill
        border.width: 1
        border.color: Qt.alpha(Theme.colors.m3onSurface, root.look.border + 0.05)
    }
    // attached: top corners rounded, concave ears into the bottom edge
    Canvas {
        id: att
        visible: !root.floating
        anchors.fill: parent
        readonly property color fill: root.fill
        onFillChanged: requestPaint()
        onWidthChanged: requestPaint()
        onHeightChanged: requestPaint()
        onVisibleChanged: requestPaint()
        readonly property real dw: root.dw
        onDwChanged: requestPaint()
        onPaint: {
            const ctx = getContext("2d");
            ctx.reset();
            const x0 = (width - root.dw) / 2, x1 = x0 + root.dw, y0 = height - root.dh, b = height, r = root.r, e = root.ear;
            ctx.beginPath();
            ctx.moveTo(x0 - e, b);
            if (e > 0) ctx.quadraticCurveTo(x0, b, x0, b - e);
            ctx.lineTo(x0, y0 + r);
            if (r > 0) ctx.quadraticCurveTo(x0, y0, x0 + r, y0);
            ctx.lineTo(x1 - r, y0);
            if (r > 0) ctx.quadraticCurveTo(x1, y0, x1, y0 + r);
            ctx.lineTo(x1, b - e);
            if (e > 0) ctx.quadraticCurveTo(x1, b, x1 + e, b);
            ctx.closePath();
            ctx.fillStyle = fill;
            ctx.fill();
        }
    }
    // app icons
    Row {
        anchors.horizontalCenter: parent.horizontalCenter
        y: parent.height - root.dh - (root.floating ? 5 : 0) + (root.dh - height) / 2
        spacing: root.dw * 0.06
        Repeater {
            model: [Theme.colors.m3primary, Theme.colors.m3tertiary, Theme.colors.m3secondary, Theme.colors.m3error, Theme.colors.m3primary]
            Rectangle {
                required property color modelData
                width: root.dh * 0.58; height: width; radius: width * 0.28
                color: modelData
            }
        }
    }
}
