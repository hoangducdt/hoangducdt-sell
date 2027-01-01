import QtQuick
import QtQuick.Effects
import qs.theme
import "../lib/focusview.js" as FocusView

MouseArea {
    id: root

    property bool disabled
    property color color: Theme.colors.m3onSurface
    property real radius: parent?.radius ?? 0
    property bool tabStop: true
    property string says: ""
    property int role: Accessible.Button
    property bool checked: false
    signal activated(var mouse)

    function press(modifiers: int): void {
        const at = { x: width / 2, y: height / 2, button: Qt.LeftButton, modifiers: modifiers, accepted: true };
        ripple.x = at.x - ripple.width / 2;
        ripple.y = at.y - ripple.height / 2;
        rippleAnim.restart();
        activated(at);
    }
    function isPress(e: var): bool {
        return (e.key === Qt.Key_Return || e.key === Qt.Key_Enter || e.key === Qt.Key_Space) && !(e.modifiers & (Qt.ControlModifier | Qt.AltModifier | Qt.MetaModifier));
    }

    activeFocusOnTab: tabStop && !disabled
    Keys.onShortcutOverride: e => e.accepted = isPress(e)
    Keys.onPressed: e => {
        if (!isPress(e)) { e.accepted = false; return; }
        e.accepted = true;
        if (!e.isAutoRepeat) press(e.modifiers);
    }
    Accessible.ignored: !tabStop
    Accessible.role: role
    Accessible.name: says !== "" ? says : activeFocus ? FocusView.textOf(parent, 3) : ""
    Accessible.focusable: tabStop
    Accessible.checkable: role === Accessible.RadioButton || role === Accessible.CheckBox
    Accessible.checked: checked
    Accessible.onPressAction: press(Qt.NoModifier)
    readonly property bool hovered: hh.hovered
    Item { anchors.fill: parent; HoverHandler { id: hh; enabled: !root.disabled } }

    anchors.fill: parent
    enabled: !disabled
    hoverEnabled: true
    cursorShape: disabled ? undefined : Qt.PointingHandCursor
    acceptedButtons: Qt.LeftButton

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

    Rectangle {
        visible: root.activeFocus
        anchors.fill: parent
        radius: Math.min(root.radius, width / 2, height / 2)
        color: "transparent"
        border.width: 2
        border.color: Theme.colors.m3primary
        z: 1
        Rectangle {
            anchors.fill: parent
            anchors.margins: 2
            radius: Math.max(0, parent.radius - 2)
            color: "transparent"
            border.width: 2
            border.color: Theme.colors.m3surface
        }
    }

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
