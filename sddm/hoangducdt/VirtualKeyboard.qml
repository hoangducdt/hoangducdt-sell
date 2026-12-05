import QtQuick
import QtQuick.VirtualKeyboard

// On-screen keyboard (needs qt6-virtualkeyboard; loaded on demand so the theme works without it).
InputPanel {
    property bool shown: false
    width: Math.min(parent.width, 1100)
    anchors.horizontalCenter: parent.horizontalCenter
    y: shown ? parent.height - height : parent.height
    Behavior on y { NumberAnimation { duration: 220; easing.type: Easing.OutCubic } }
}
