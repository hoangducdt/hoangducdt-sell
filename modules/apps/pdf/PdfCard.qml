import QtQuick
import qs.theme
import qs.services
import qs.components

Item {
    id: root
    FocusFence {}
    Keys.onEscapePressed: closed()

    property bool open: false
    property string title: ""
    property string accept: ""
    property bool ready: true
    property bool instant: false
    default property alias content: slot.data
    signal accepted()
    signal closed()

    visible: open
    anchors.fill: parent
    z: 50

    Rectangle { anchors.fill: parent; color: Theme.colors.m3scrim; opacity: 0.32 }
    MouseArea { anchors.fill: parent; hoverEnabled: true; onWheel: {} }
    StyledRect {
        anchors.centerIn: parent
        width: Math.min(440, parent.width - Theme.spacing.large * 2)
        height: body.implicitHeight + Theme.padding.large * 2
        radius: Theme.rounding.large
        color: Theme.colors.m3surfaceContainerHigh
        Column {
            id: body
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: Theme.padding.large }
            spacing: Theme.spacing.normal
            StyledText { width: parent.width; text: root.title; size: "larger"; font.weight: Font.Medium }
            Flickable {
                width: parent.width
                height: Math.min(slot.implicitHeight, Math.max(80, root.height - 180))
                contentHeight: slot.implicitHeight
                interactive: contentHeight > height
                clip: interactive
                boundsBehavior: Flickable.StopAtBounds
                Column { id: slot; width: parent.width; spacing: Theme.spacing.normal }
            }
            Row {
                anchors.right: parent.right
                spacing: Theme.spacing.small
                Chip { visible: !root.instant; text: I18n.tr("Huỷ"); onClicked: root.closed() }
                Chip { text: root.accept; selected: true; enabled: root.ready; opacity: enabled ? 1 : 0.5; onClicked: root.accepted() }
            }
        }
    }
}
