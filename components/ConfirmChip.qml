import QtQuick

Chip {
    id: root

    property string label
    property string confirmLabel
    property string confirmIcon: "warning"
    property string idleIcon: ""
    property bool needed: true
    readonly property bool armed: ask.on
    property var subject
    signal confirmed

    icon: armed ? confirmIcon : idleIcon
    text: armed ? confirmLabel : label
    selected: armed
    opacity: enabled ? 1 : 0.4
    onClicked: if (!needed || ask.press()) confirmed()
    AskTwice { id: ask; shown: root.visible; subject: root.subject }
}
