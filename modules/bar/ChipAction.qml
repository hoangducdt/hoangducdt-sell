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
    property var subject
    readonly property bool armed: ask.on
    signal clicked

    implicitWidth: size
    implicitHeight: size
    radius: Theme.rounding.full
    color: armed ? root.tint : "transparent"
    MaterialIcon { anchors.centerIn: parent; icon: root.icon; fill: 1; font.pixelSize: root.iconSize; color: root.armed ? Theme.colors.m3error : root.tint }
    StateLayer { id: hover; color: root.tint; onActivated: { Sounds.play("click"); if (root.confirm === "" || ask.press()) root.clicked(); } }
    AskTwice { id: ask; shown: root.visible; subject: root.subject }
    BarInfo { target: root; text: root.armed ? root.confirm : root.tooltip; hovered: hover.hovered }
}
