import QtQuick
import qs.theme
import qs.services
import qs.components

StyledRect {
    id: root
    property string icon
    property color tint: Theme.colors.m3onSurface
    property int size: 24
    property int iconSize: 16
    property string tooltip: ""
    property string confirm: ""
    property bool armed: false
    signal clicked

    implicitWidth: size
    implicitHeight: size
    radius: Theme.rounding.full
    color: armed ? root.tint : "transparent"
    MaterialIcon { anchors.centerIn: parent; icon: root.icon; fill: 1; font.pixelSize: root.iconSize; color: root.armed ? Theme.colors.m3error : root.tint }
    StateLayer { id: hover; color: root.tint; onActivated: { Sounds.play("click"); if (root.confirm !== "" && !root.armed) { root.armed = true; return; } root.armed = false; root.clicked(); } }
    Timer { interval: 4000; running: root.armed; onTriggered: root.armed = false }
    BarInfo { target: root; text: root.armed ? root.confirm : root.tooltip; hovered: hover.hovered }
}
