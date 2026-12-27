import QtQuick
import qs.theme
import qs.services
import qs.components

StyledRect {
    id: root

    property alias input: line
    property alias text: line.text
    property bool bad: false
    property bool hides: false
    property bool peek: false
    property string hint: ""
    signal accepted()
    signal escaped()

    height: 40
    radius: Theme.rounding.small
    color: Theme.colors.m3surfaceContainerHighest
    border.width: bad || line.activeFocus ? 2 : 1
    border.color: bad ? Theme.colors.m3error : line.activeFocus ? Theme.colors.m3primary : Theme.colors.m3outline

    TextInput {
        id: line
        anchors { fill: parent; leftMargin: Theme.padding.normal; rightMargin: root.hides ? eye.width + Theme.padding.small * 2 : Theme.padding.normal }
        verticalAlignment: TextInput.AlignVCenter
        color: Theme.colors.m3onSurface
        selectionColor: Theme.colors.m3primary
        selectedTextColor: Theme.colors.m3onPrimary
        font.family: Theme.fontFamily
        font.pixelSize: Theme.fontSize.normal
        echoMode: root.hides && !root.peek ? TextInput.Password : TextInput.Normal
        inputMethodHints: root.hides ? Qt.ImhSensitiveData | Qt.ImhNoPredictiveText : Qt.ImhNone
        clip: true
        selectByMouse: true
        activeFocusOnTab: true
        onAccepted: root.accepted()
        Keys.onEscapePressed: root.escaped()
    }
    StyledText {
        anchors { left: line.left; right: line.right; verticalCenter: parent.verticalCenter }
        visible: line.text === "" && root.hint !== ""
        text: root.hint
        color: Theme.colors.m3outline
    }
    IconButton {
        id: eye
        visible: root.hides
        anchors { right: parent.right; rightMargin: Theme.padding.small; verticalCenter: parent.verticalCenter }
        icon: root.peek ? "visibility_off" : "visibility"
        iconSize: 18
        tooltip: root.peek ? I18n.tr("Ẩn mật khẩu") : I18n.tr("Hiện mật khẩu")
        onClicked: root.peek = !root.peek
    }
}
