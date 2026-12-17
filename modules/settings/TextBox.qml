import QtQuick
import qs.theme
import qs.components

// Single-line input; emits `committed` on Enter or focus loss.
StyledRect {
    id: root

    property alias text: input.text
    property string placeholder: ""
    property int boxWidth: 220
    signal committed(string text)
    // 6.118.1: type in it now, its text selected
    function focusInput(): void { input.forceActiveFocus(); input.selectAll(); }

    implicitWidth: boxWidth
    implicitHeight: 36
    radius: Theme.rounding.full
    color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
    border.width: input.activeFocus ? 2 : 0
    border.color: Theme.colors.m3primary

    TextInput {
        id: input
        anchors.fill: parent
        anchors.leftMargin: Theme.padding.large
        anchors.rightMargin: Theme.padding.large
        verticalAlignment: TextInput.AlignVCenter
        color: Theme.colors.m3onSurface
        selectionColor: Theme.colors.m3primary
        font.family: Theme.fontFamily
        font.pixelSize: Theme.fontSize.normal
        clip: true
        onAccepted: root.committed(text)
        onActiveFocusChanged: if (!activeFocus) root.committed(text)
        Keys.onPressed: e => EmacsKeys.handle(input, e, [], false)   // 6.106
    }
    StyledText {
        anchors.fill: parent
        anchors.leftMargin: Theme.padding.large
        visible: input.text === "" && !input.activeFocus
        text: root.placeholder
        color: Theme.colors.m3outline
    }
}
