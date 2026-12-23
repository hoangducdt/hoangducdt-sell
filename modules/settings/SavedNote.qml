import QtQuick
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components

StyledText {
    property string file
    visible: !NiriCfg.absent(file)
    text: NiriCfg.said(file) || " "
    size: "small"
    color: NiriCfg.messageOk ? Theme.colors.m3primary : Theme.colors.m3error
    Layout.fillWidth: true
    wrapMode: Text.Wrap
}
