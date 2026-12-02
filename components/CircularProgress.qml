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
    Column {
        anchors.centerIn: parent
        MaterialIcon { anchors.horizontalCenter: parent.horizontalCenter; visible: root.icon !== ""; icon: root.icon; color: root.color; font.pixelSize: Theme.fontSize.larger }
        StyledText { anchors.horizontalCenter: parent.horizontalCenter; text: root.label; size: "larger"; font.weight: Font.Bold }
        StyledText { anchors.horizontalCenter: parent.horizontalCenter; visible: text !== ""; text: root.sublabel; size: "small"; color: Theme.colors.m3onSurfaceVariant }
    }
}
