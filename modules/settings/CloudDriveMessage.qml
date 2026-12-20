import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

// The answer to the last command to the drive, shown next to what was pressed (at: S.messagePlace) and gone
// after a few seconds — one place for all left it out of sight (audit 6.159.10 UX-11).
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
