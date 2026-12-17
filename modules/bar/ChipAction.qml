import QtQuick
import qs.theme
import qs.services
import qs.components

// A round button inside a bar chip (RecordIndicator): its icon in the chip's own text colour.
StyledRect {
    id: root
    property string icon
    property color tint: Theme.colors.m3onSurface
    property int size: 24
    property int iconSize: 16
    property string tooltip: ""
    signal clicked

    implicitWidth: size
    implicitHeight: size
    radius: Theme.rounding.full
    color: "transparent"
    MaterialIcon { anchors.centerIn: parent; icon: root.icon; fill: 1; font.pixelSize: root.iconSize; color: root.tint }
    StateLayer { id: hover; color: root.tint; onActivated: { Sounds.play("click"); root.clicked(); } }
    BarInfo { target: root; text: root.tooltip; hovered: hover.hovered }
}
