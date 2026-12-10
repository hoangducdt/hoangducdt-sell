import QtQuick
import qs.theme
import "../../lib/styles.js" as Styles

// Mini screen showing a style's shape: bar (floating pills / band), frame, rounding,
// transparency and a drawer attached to the right edge. `name` = style id.
Item {
    id: root
    property string name: "floating"
    readonly property var st: Styles.resolve(name)
    readonly property real k: height / 160          // preview scale (a ~1080p screen → 160 px tall)
    readonly property real barH: Math.max(5, st.bar.height * k * 0.42)
    readonly property real r: Math.max(1.5, st.rounding.normal * k * 0.7)
    readonly property real gap: st.bar.floating ? Math.max(2, st.bar.margin * k * 0.7) : 0
    readonly property bool frame: st.frame.enabled
    readonly property real alpha: st.transparency.enabled ? Math.min(0.85, st.transparency.base) : 1
    readonly property color surf: Qt.alpha(Theme.colors.m3surface, alpha)

    // wallpaper
    Rectangle {
        anchors.fill: parent
        radius: 6
        gradient: Gradient {
            orientation: Gradient.Vertical
            GradientStop { position: 0; color: Qt.tint(Theme.colors.m3surfaceContainerHigh, Qt.alpha(Theme.colors.m3primary, 0.35)) }
            GradientStop { position: 1; color: Qt.tint(Theme.colors.m3surfaceContainer, Qt.alpha(Theme.colors.m3tertiary, 0.3)) }
        }
    }
    // frame: band + thin border around the screen
    Rectangle {
        visible: root.frame
        anchors.fill: parent
        radius: 6
        color: "transparent"
        border.width: Math.max(2, root.st.frame.thickness * root.k + 2)
        border.color: root.surf
    }
    // bar: one band (flat/framed) or separate pills (floating styles)
    Rectangle {
        visible: !root.st.bar.separatePills || root.frame
        x: root.gap; y: root.gap
        width: parent.width - root.gap * 2
        height: root.barH
        radius: root.st.bar.floating ? root.r : (root.frame ? 6 : 0)
        topLeftRadius: root.frame || root.st.bar.floating ? radius : 6
        topRightRadius: topLeftRadius
        color: root.surf
    }
    Repeater {
        model: root.st.bar.separatePills && !root.frame ? [0.03, 0.4, 0.78] : []
        Rectangle {
            required property real modelData
            x: root.width * modelData + root.gap
            y: root.gap
            width: root.width * (modelData === 0.4 ? 0.22 : 0.17)
            height: root.barH
            radius: Math.min(height / 2, root.r)
            topLeftRadius: root.st.bar.attached ? 0 : radius
            topRightRadius: root.st.bar.attached ? 0 : radius
            color: root.surf
            border.width: root.st.border.width > 0 ? 1 : 0
            border.color: Qt.alpha(Theme.colors.m3onSurface, 0.25)
        }
    }
    // drawer attached under the bar on the right
    Rectangle {
        readonly property real topY: root.frame || !root.st.bar.separatePills ? root.gap + root.barH : 0
        x: parent.width - width - (root.frame ? Math.max(2, root.st.frame.thickness * root.k + 2) : 0)
        y: topY
        width: parent.width * 0.34
        height: parent.height * 0.55
        color: root.surf
        topLeftRadius: root.st.bar.separatePills && !root.frame ? root.r : 0
        bottomLeftRadius: root.r * 1.4
        bottomRightRadius: root.frame ? root.r : 0
        Column {
            anchors.fill: parent
            anchors.margins: Math.max(3, root.r * 0.8)
            anchors.topMargin: Math.max(3, root.r * 0.8) + (root.st.bar.separatePills && !root.frame ? root.barH + root.gap : 0)
            spacing: 3
            Repeater {
                model: 3
                Rectangle { width: parent.width; height: 5; radius: Math.min(2.5, root.r); color: Qt.alpha(Theme.colors.m3onSurface, 0.18) }
            }
        }
    }
}
