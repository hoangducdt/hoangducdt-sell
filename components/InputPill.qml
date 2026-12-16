import QtQuick
import qs.theme
import qs.services

// A pill text box (passwords, PINs, codes): rounded field, placeholder while empty, red edge on
// error. text / accepted() like a TextInput; `field` for the rest (focus, maximumLength, hints…).
StyledRect {
    id: ip

    property alias field: input
    property alias text: input.text
    property string placeholder: ""
    property bool error: false
    property bool password: false
    property int fontSize: Theme.fontSize.larger
    property int sidePadding: Theme.padding.large
    property bool emacs: true            // 6.106: Emacs keys (services/EmacsKeys.qml); off where keys are captured
    signal accepted()

    implicitHeight: 48
    radius: Theme.rounding.full
    color: Theme.tint(Theme.colors.m3surfaceContainerHighest)
    border.width: error ? 2 : 0
    border.color: Theme.colors.m3error

    TextInput {
        id: input
        anchors.fill: parent
        anchors.leftMargin: ip.sidePadding
        anchors.rightMargin: ip.sidePadding
        verticalAlignment: TextInput.AlignVCenter
        echoMode: ip.password ? TextInput.Password : TextInput.Normal
        color: Theme.colors.m3onSurface
        font.family: Theme.fontFamily
        font.pixelSize: ip.fontSize
        clip: true
        onAccepted: ip.accepted()
        Keys.onPressed: e => { if (ip.emacs) EmacsKeys.handle(input, e, [], ip.password); }
    }
    StyledText {
        anchors.fill: parent
        anchors.leftMargin: ip.sidePadding
        verticalAlignment: Text.AlignVCenter
        visible: input.text === "" && ip.placeholder !== ""
        text: ip.placeholder
        color: Theme.colors.m3outline
    }
}
