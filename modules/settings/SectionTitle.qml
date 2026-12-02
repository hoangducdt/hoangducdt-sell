import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// Section heading in Settings (translated with I18n).
Item {
    id: root
    property string text: ""
    Layout.fillWidth: true
    Layout.topMargin: Theme.spacing.large
    implicitHeight: t.implicitHeight
    StyledText {
        id: t
        width: parent.width
        text: I18n.tr(root.text)
        size: "larger"
        font.weight: Font.Bold
        color: Theme.colors.m3primary
        wrapMode: Text.Wrap
    }
}
