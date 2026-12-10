import QtQuick
import qs.theme
import qs.components
import "../../lib/nirianim.js" as A

// Looping mini preview of a window open (or close) style, like the wallpaper transition tiles:
// a little desktop, and a window drawn with the same scale / pivot / shift / opacity numbers the
// niri shader uses (A.effectFrame) on the style's own curve (or spring), stretched to ~1 s so
// it can be seen. Runs while visible (the Settings page is open), like the wallpaper tiles.
Item {
    id: root
    property string effect: "niri"
    property string which: "open"
    readonly property var style: A.effectLook(root.effect)
    readonly property var timing: style ? style[which].t : { kind: "easing", "duration-ms": 250, curve: "ease-out-cubic" }
    // the real length (s); the preview plays it over `shown` seconds (springs keep their bounce)
    readonly property real length: timing.kind === "spring" ? A.springDuration(timing["damping-ratio"], timing.stiffness, timing.epsilon) : timing["duration-ms"] / 1000
    readonly property real shown: 1.0
    property real u: 0                                  // 0 → 1 over the shown length
    readonly property real p: timing.kind === "spring" ? A.springAt(u * length, timing["damping-ratio"], timing.stiffness) : A.easeAt(u, timing.curve)
    readonly property var frame: A.effectFrame(root.effect, root.which, root.p)

    implicitWidth: 120
    implicitHeight: 70

    SequentialAnimation on u {
        id: cycle
        readonly property int leadMs: 500
        readonly property int tailMs: 700
        loops: Animation.Infinite
        running: root.visible && !Theme.calm
        PauseAnimation { duration: cycle.leadMs }
        NumberAnimation { from: 0; to: 1; duration: root.shown * 1000 }
        PauseAnimation { duration: cycle.tailMs }
    }

    // the desktop
    Rectangle {
        anchors.fill: parent
        radius: 8
        color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
        MaterialIcon { anchors.centerIn: parent; icon: "landscape"; color: Theme.colors.m3outline; font.pixelSize: 26; opacity: 0.6 }
    }
    // the window
    Rectangle {
        id: win
        width: parent.width * 0.66
        height: parent.height * 0.72
        anchors.centerIn: parent
        radius: 6
        clip: true
        opacity: root.frame.op
        gradient: Gradient { orientation: Gradient.Horizontal; GradientStop { position: 0; color: Theme.colors.m3primary } GradientStop { position: 1; color: Theme.colors.m3tertiary } }
        Rectangle { width: parent.width; height: 9; color: Qt.alpha(Theme.colors.m3onPrimary, 0.25) }
        MaterialIcon { anchors.centerIn: parent; anchors.verticalCenterOffset: 4; icon: "terminal"; color: Theme.colors.m3onPrimary; font.pixelSize: 22 }
        transform: [
            Scale { origin.x: win.width * root.frame.px; origin.y: win.height * root.frame.py; xScale: root.frame.sx; yScale: root.frame.sy },
            Translate { y: win.height * root.frame.ty }
        ]
    }
}
