import QtQuick
import QtQuick.VirtualKeyboard

InputPanel {
    property bool shown: false
    width: Math.min(parent.width, 1100)
    anchors.horizontalCenter: parent.horizontalCenter
    y: shown ? parent.height - height : parent.height
    Behavior on y { NumberAnimation { duration: 220; easing.type: Easing.OutCubic } }
}
