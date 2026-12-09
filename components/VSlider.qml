import QtQuick
import qs.theme

// Vertical slim slider (equaliser band), same look as StyledSlider: thin track, primary fill
// from the centre line (0 dB) when `bipolar`, round knob with a soft ring.
Item {
    id: root

    property real from: -12
    property real to: 12
    property real value: 0
    property real stepSize: 0.5
    property bool bipolar: from < 0 && to > 0
    property real track: 6
    signal moved(real value)

    readonly property real knob: 16
    readonly property real frac: (value - from) / (to - from)
    readonly property real travel: Math.max(1, height - knob)
    readonly property real knobY: (1 - frac) * travel
    readonly property real zeroY: (1 - (0 - from) / (to - from)) * travel + knob / 2
    implicitWidth: 22
    implicitHeight: 120
    opacity: enabled ? 1 : 0.45 // Item.enabled also disables the MouseArea

    function setFromY(y: real): void {
        const f = 1 - Math.max(0, Math.min(1, (y - knob / 2) / travel));
        let v = from + f * (to - from);
        v = Math.round(v / stepSize) * stepSize;
        if (v !== value) moved(v);
    }

    Rectangle {
        anchors.horizontalCenter: parent.horizontalCenter
        y: root.knob / 2 - root.track / 2
        width: root.track
        height: root.travel + root.track
        radius: width / 2
        color: Theme.colors.m3surfaceContainerHighest
    }
    // Fill between 0 dB and the value (or from the bottom when not bipolar)
    Rectangle {
        readonly property real a: root.bipolar ? root.zeroY : root.travel + root.knob / 2
        readonly property real b: root.knobY + root.knob / 2
        anchors.horizontalCenter: parent.horizontalCenter
        y: Math.min(a, b) - root.track / 2
        width: root.track
        height: Math.abs(a - b) + root.track
        radius: width / 2
        color: Theme.colors.m3primary
        Behavior on y { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(80 * Theme.animScale) } }
        Behavior on height { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(80 * Theme.animScale) } }
    }
    // 0 dB tick
    Rectangle {
        visible: root.bipolar
        anchors.horizontalCenter: parent.horizontalCenter
        y: root.zeroY - 0.5
        width: root.track + 6
        height: 1
        color: Theme.colors.m3outline
    }
    Rectangle {
        anchors.horizontalCenter: parent.horizontalCenter
        y: root.knobY
        width: root.knob + (mouse.pressed || mouse.containsMouse ? 2 : 0)
        height: width
        radius: width / 2
        color: Theme.colors.m3onPrimary
        border.width: 4
        border.color: Theme.colors.m3primary
        Behavior on y { enabled: Theme.animScale > 0; NumberAnimation { duration: Math.round(80 * Theme.animScale) } }
    }
    MouseArea {
        id: mouse
        anchors.fill: parent
        anchors.margins: -4
        hoverEnabled: true
        cursorShape: Qt.PointingHandCursor
        onPressed: m => root.setFromY(m.y - 4)
        onPositionChanged: m => { if (pressed) root.setFromY(m.y - 4); }
        onWheel: w => root.moved(Math.max(root.from, Math.min(root.to, root.value + (w.angleDelta.y > 0 ? 1 : -1))))
        onDoubleClicked: root.moved(0)
    }
}
