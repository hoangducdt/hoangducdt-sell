import QtQuick
import QtQuick.Controls
import qs.theme
import qs.services

Switch {
    id: root

    property var real
    checked: real === true
    function resync(): void { checked = Qt.binding(() => root.real === true); }
    onToggled: {
        Sounds.play("switch");
        if (real !== undefined) Qt.callLater(resync);
    }

    implicitWidth: 52
    implicitHeight: 32
    opacity: enabled ? 1 : 0.38

    indicator: StyledRect {
        anchors.fill: parent
        radius: Theme.rounding.full
        color: root.checked ? Theme.colors.m3primary : Theme.tint(Theme.colors.m3surfaceContainerHighest)
        border.width: root.checked ? 0 : 2
        border.color: Theme.colors.m3outline
        Rectangle { visible: root.visualFocus; anchors.fill: parent; anchors.margins: -3; radius: height / 2; color: "transparent"; border.width: 2; border.color: Theme.colors.m3primary }

        StyledRect {
            property real size: root.checked ? 24 : (root.pressed ? 28 : 16)
            width: size
            height: size
            radius: size / 2
            anchors.verticalCenter: parent.verticalCenter
            x: root.checked ? parent.width - width - 4 : (parent.height - height) / 2
            color: root.checked ? Theme.colors.m3onPrimary : Theme.colors.m3outline

            Behavior on x { Anim { kind: "fastSpatial" } }
            Behavior on size { Anim { kind: "fastSpatial" } }
        }
    }
    contentItem: Item {}
}
