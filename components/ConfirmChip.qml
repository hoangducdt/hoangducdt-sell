import QtQuick

Chip {
    id: root

    property string label
    property string confirmLabel
    property string confirmIcon: "warning"
    property string idleIcon: ""
    property bool armed: false
    property var subject
    onSubjectChanged: armed = false
    signal confirmed

    icon: armed ? confirmIcon : idleIcon
    text: armed ? confirmLabel : label
    selected: armed
    opacity: enabled ? 1 : 0.4
    onClicked: {
        if (armed) confirmed();
        armed = !armed;
    }
    Timer { interval: 4000; running: root.armed; onTriggered: root.armed = false }
}
