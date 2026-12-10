import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.components

// name · [badge] · value (Enter saves) · [switch] · delete — used by the config editors.
StyledRect {
    id: root
    property string name
    property string badge: ""
    property string value
    property bool editable: true
    property bool toggle: false
    property bool enabledOpt: true
    signal edited(string value)
    signal removed
    signal toggled(bool on)
    Layout.fillWidth: true
    implicitHeight: 40
    radius: Theme.rounding.small
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)
    opacity: toggle && !enabledOpt ? 0.6 : 1
    RowLayout {
        anchors.fill: parent; anchors.leftMargin: 10; anchors.rightMargin: 4
        spacing: 6
        StyledRect {
            visible: root.badge !== ""
            implicitWidth: bl.implicitWidth + 12; implicitHeight: 20; radius: 10
            color: Theme.tint(Theme.colors.m3tertiaryContainer)
            StyledText { id: bl; anchors.centerIn: parent; text: root.badge; size: "small"; color: Theme.colors.m3onTertiaryContainer }
        }
        StyledText { text: root.name; font.family: Theme.monoFamily; font.weight: Font.DemiBold; Layout.preferredWidth: Math.min(implicitWidth, 260); elide: Text.ElideRight }
        TextBox {
            Layout.fillWidth: true
            boxWidth: 120
            enabled: root.editable
            text: root.value
            onCommitted: t => { if (t !== root.value) root.edited(t); }
        }
        StyledSwitch { visible: root.toggle; checked: root.enabledOpt; onToggled: root.toggled(checked) }
        IconButton { icon: "delete"; padding: 4; onClicked: root.removed() }
    }
}
