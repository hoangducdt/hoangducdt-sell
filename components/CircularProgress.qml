import QtQuick
import QtQuick.Shapes
import qs.theme

// Ring gauge (value 0..1) with a centred label.
Item {
    id: root

    property real value: 0
    property real thickness: 8
    property color color: Theme.colors.m3primary
    property color trackColor: Theme.colors.m3secondaryContainer
    property string label: ""
    property string sublabel: ""
    property string detail: ""      // a third line (e.g. a temperature), under the sublabel
    property string icon: ""
    // false for a gauge refreshed on a timer: one frame per refresh instead of an animation
    // (each frame of a desktop widget makes niri recompose the whole output)
    property bool animated: true

    implicitWidth: 110
    implicitHeight: 110

    Behavior on value { enabled: root.animated; Anim { kind: "standard" } }

    Shape {
        anchors.fill: parent
        preferredRendererType: Shape.CurveRenderer
        ShapePath {
            strokeColor: root.trackColor
            strokeWidth: root.thickness
            fillColor: "transparent"
            capStyle: ShapePath.RoundCap
            PathAngleArc {
                centerX: root.width / 2; centerY: root.height / 2
                radiusX: root.width / 2 - root.thickness; radiusY: radiusX
                startAngle: 135; sweepAngle: 270
            }
        }
        ShapePath {
            strokeColor: root.color
            strokeWidth: root.thickness
            fillColor: "transparent"
            capStyle: ShapePath.RoundCap
            PathAngleArc {
                centerX: root.width / 2; centerY: root.height / 2
                radiusX: root.width / 2 - root.thickness; radiusY: radiusX
                startAngle: 135; sweepAngle: 270 * Math.max(0.001, Math.min(1, root.value))
            }
        }
    }
    // what fits inside the ring: texts elide to it, and the whole column shrinks to it when a big
    // appearance.scale makes it taller (it overflowed the arc on small desktop widgets)
    readonly property real inner: Math.max(1, (width - 2 * thickness) * 0.82)
    Column {
        id: col
        anchors.centerIn: parent
        scale: Math.min(1, root.inner / Math.max(1, implicitHeight))
        MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; visible: root.icon !== ""; icon: root.icon; color: root.color; font.pixelSize: Theme.fontSize.larger }
        StyledText { anchors.horizontalCenter: parent.horizontalCenter; width: Math.min(implicitWidth, root.inner); horizontalAlignment: Text.AlignHCenter; elide: Text.ElideRight; text: root.label; size: "larger"; font.weight: Font.Bold }
        StyledText { anchors.horizontalCenter: parent.horizontalCenter; width: Math.min(implicitWidth, root.inner * 0.9); horizontalAlignment: Text.AlignHCenter; elide: Text.ElideRight; visible: text !== ""; text: root.sublabel; size: "small"; color: Theme.colors.m3onSurfaceVariant }
        StyledText { anchors.horizontalCenter: parent.horizontalCenter; width: Math.min(implicitWidth, root.inner * 0.9); horizontalAlignment: Text.AlignHCenter; elide: Text.ElideRight; visible: text !== ""; text: root.detail; size: "small"; color: Theme.colors.m3onSurfaceVariant }
    }
}
