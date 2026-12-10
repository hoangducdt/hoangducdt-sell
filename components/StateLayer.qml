import QtQuick
import QtQuick.Effects
import qs.theme

// Hover tint + press ripple, clipped to the parent's radius. Put it inside a StyledRect.
MouseArea {
    id: root

    property bool disabled
    property color color: Theme.colors.m3onSurface
    property real radius: parent?.radius ?? 0
    signal activated(var mouse)
    // the pointer is over it: from a HoverHandler, not containsMouse. An item stacked above (a bar
    // module's HoverOpen) keeps hover events from this MouseArea; containsMouse then turns true
    // on a press and never back, and the tint / tooltip stayed up.
    readonly property bool hovered: hh.hovered
    HoverHandler { id: hh; enabled: !root.disabled }

    anchors.fill: parent
    enabled: !disabled
    hoverEnabled: true
    cursorShape: disabled ? undefined : Qt.PointingHandCursor
    acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton

    onClicked: m => activated(m)
    onPressed: m => {
        ripple.x = m.x - ripple.width / 2;
        ripple.y = m.y - ripple.height / 2;
        rippleAnim.restart();
    }

    Rectangle {
        anchors.fill: parent
        radius: root.radius
        color: root.color
        opacity: root.pressed ? 0.12 : root.hovered ? 0.08 : 0

        Behavior on opacity {
            Anim { kind: "effects" }
        }
    }

    // the ripple is masked to the button's rounded shape (a plain clip is rectangular);
    // the layer only exists while it animates
    Rectangle {
        id: rippleMask
        anchors.fill: parent
        radius: Math.min(root.radius, width / 2, height / 2)
        visible: false
        layer.enabled: rippleAnim.running
    }
    Item {
        anchors.fill: parent
        clip: true
        layer.enabled: rippleAnim.running
        layer.effect: MultiEffect {
            maskEnabled: true
            maskSource: rippleMask
            maskThresholdMin: 0.5
            maskSpreadAtMin: 1.0
        }

        Rectangle {
            id: ripple

            readonly property real size: Math.hypot(root.width, root.height) * 2
            width: size
            height: width
            radius: width / 2
            color: root.color
            opacity: 0
            scale: 0
        }
    }

    ParallelAnimation {
        id: rippleAnim

        NumberAnimation { target: ripple; property: "scale"; from: 0; to: 1; duration: Theme.duration("expressiveSlowSpatial"); easing.type: Easing.OutCubic }
        SequentialAnimation {
            NumberAnimation { target: ripple; property: "opacity"; to: 0.12; duration: Math.round(Theme.animScale) }
            PauseAnimation { duration: Theme.duration("expressiveFastEffects") }
            NumberAnimation { target: ripple; property: "opacity"; to: 0; duration: Theme.duration("expressiveSlowEffects") * 2 }
        }
    }
}
