import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services

StyledRect {
    id: root

    property alias text: input.text
    property alias field: input
    property string placeholder: I18n.tr("Tìm kiếm…")
    property string icon: "search"
    property bool emacs: true
    property var emacsSkip: []

    implicitHeight: 44
    implicitWidth: 320
    radius: Theme.rounding.full
    color: Theme.tint(Theme.colors.m3surfaceContainerHigh)

    RowLayout {
        anchors.fill: parent
        anchors.leftMargin: Theme.padding.large
        anchors.rightMargin: Theme.padding.large
        spacing: Theme.spacing.normal

        MaterialIcon {
            visible: root.icon !== ""
            icon: root.icon
            fallback: ""
            color: Theme.colors.m3onSurfaceVariant
        }
        Item {
            Layout.fillWidth: true
            Layout.fillHeight: true

            TextInput {
                id: input
                activeFocusOnTab: true

                anchors.fill: parent
                verticalAlignment: TextInput.AlignVCenter
                color: Theme.colors.m3onSurface
                selectionColor: Theme.colors.m3primary
                selectedTextColor: Theme.colors.m3onPrimary
                font.family: Theme.fontFamily
                font.pixelSize: Theme.fontSize.normal
                clip: true
                Keys.onPressed: e => { if (root.emacs) EmacsKeys.handle(input, e, root.emacsSkip, false); }
            }
            StyledText {
                anchors.fill: parent
                visible: input.text === ""
                text: root.placeholder
                color: Theme.colors.m3outline
            }
        }
    }
}
