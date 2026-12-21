import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

StyledText {
    required property CloudDrive drive
    property string at: "top"
    visible: drive.message !== "" && drive.messageAt === at
    Layout.fillWidth: true
    Layout.leftMargin: Theme.spacing.large
    wrapMode: Text.WordWrap
    textFormat: Text.PlainText
    color: drive.messageOk ? Theme.colors.m3onSurfaceVariant : Theme.colors.m3error
    text: drive.message
}
