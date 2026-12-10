import QtQuick
import QtQuick.Controls
import qs.theme
import qs.services

Switch {
    id: root

    onToggled: Sounds.play("switch")

    implicitWidth: 52
    implicitHeight: 32
    // locked (enabled: false): faded, so it does not look like it can be flipped
    opacity: enabled ? 1 : 0.38

    indicator: StyledRect {
        anchors.fill: parent
        radius: Theme.rounding.full
        color: root.checked ? Theme.colors.m3primary : Theme.tint(Theme.colors.m3surfaceContainerHighest)
        border.width: root.checked ? 0 : 2
        border.color: Theme.colors.m3outline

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
