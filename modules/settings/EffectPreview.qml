import QtQuick
import qs.theme
import "../../lib/nirianim.js" as A

// A tiny screen with a window opening (or closing) the way the niri shader will draw it: the
// same scale / pivot / shift / opacity numbers (A.effectFrame) on the style's own timing, slowed
// 3× so it can be seen. Loops while `playing` (the selected tile) or hovered; at rest it shows the
// window part-way through (over a faint outline of the whole window), so every style looks its own.
Item {
    id: root
    property string effect: "niri"
    property string which: "open"
    property bool playing: false
    readonly property real restP: which === "open" ? 0.15 : 0.85   // at rest: part-way through
    property real p: restP
    readonly property var style: A.effectLook(root.effect)
    readonly property var timing: style ? style[which].t : { kind: "easing", "duration-ms": 250, curve: "ease-out-cubic" }
    readonly property real length: timing.kind === "spring" ? A.springDuration(timing["damping-ratio"], timing.stiffness, timing.epsilon) : timing["duration-ms"] / 1000
    readonly property var frame: A.effectFrame(root.effect, root.which, root.p)

    implicitWidth: 120
    implicitHeight: 60

    property real t: 0
    FrameAnimation {
        running: (root.playing || hover.hovered) && root.visible
        onRunningChanged: if (!running) { root.t = 0; root.p = root.restP; }
        onTriggered: {
            root.t += frameTime / 3;
            const cycle = root.length + 0.6, u = root.t % cycle;
            const x = u >= root.length ? 1 : (root.timing.kind === "spring" ? A.springAt(u, root.timing["damping-ratio"], root.timing.stiffness) : A.easeAt(u / root.length, root.timing.curve));
            // closing: hold the window for a moment, then play; opening: hold the empty screen
            root.p = u >= root.length ? (root.which === "open" ? 1 : 0) : x;
        }
    }

    HoverHandler { id: hover }
    // where the window ends up (open) / starts (close)
    Rectangle {
        width: win.width; height: win.height
        anchors.centerIn: parent
        radius: 4
        color: "transparent"
        border.width: 1
        border.color: Qt.alpha(Theme.colors.m3outline, 0.35)
    }
    Rectangle {
        id: win
        width: parent.width * 0.62
        height: parent.height * 0.7
        anchors.centerIn: parent
        radius: 4
        color: Theme.colors.m3surfaceContainerLowest
        border.width: 1
        border.color: Theme.colors.m3primary
        opacity: root.frame.op
        Rectangle { x: 0; y: 0; width: parent.width; height: 7; radius: 4; color: Qt.alpha(Theme.colors.m3primary, 0.5) }
        Rectangle { x: 6; y: 13; width: parent.width * 0.55; height: 3; radius: 1.5; color: Theme.colors.m3outline }
        Rectangle { x: 6; y: 20; width: parent.width * 0.35; height: 3; radius: 1.5; color: Theme.colors.m3outline }
        transform: [
            Scale { origin.x: win.width * root.frame.px; origin.y: win.height * root.frame.py; xScale: root.frame.sx; yScale: root.frame.sy },
            Translate { y: win.height * root.frame.ty }
        ]
    }
}
