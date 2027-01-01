import QtQuick
import qs.theme
import qs.components

StyledRect {
    id: root

    property alias text: input.text
    property alias field: input
    property string placeholder: ""
    property string icon: "search"

    implicitHeight: 40
    implicitWidth: 320
    radius: Theme.rounding.full
    color: Theme.tint(Theme.colors.m3surfaceContainerHighest)

    MaterialIcon { id: sign; anchors { left: parent.left; leftMargin: Theme.padding.normal; verticalCenter: parent.verticalCenter } icon: root.icon; color: Theme.colors.m3onSurfaceVariant }
    TextInput {
        id: input
        activeFocusOnTab: true
        anchors { left: sign.right; leftMargin: Theme.spacing.small; right: parent.right; rightMargin: Theme.padding.normal; top: parent.top; bottom: parent.bottom }
        verticalAlignment: TextInput.AlignVCenter
        color: Theme.colors.m3onSurface
        selectionColor: Theme.colors.m3primary
        selectedTextColor: Theme.colors.m3onPrimary
        selectByMouse: true
        font { family: Theme.fontFamily; pixelSize: Theme.fontSize.normal }
        clip: true
        StyledText { anchors.fill: parent; visible: input.text === "" && input.preeditText === ""; text: root.placeholder; color: Theme.colors.m3outline; elide: Text.ElideRight; marquee: false }
    }
}
