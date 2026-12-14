import QtQuick
import Quickshell.Widgets
import qs.theme

// A notification's round icon (toasts + history): a picture fills the disc (rounded clip, cropped,
// decoded small — `clip: true` would cut to the box and leave its corners outside the disc), a
// theme icon sits in it; none: the bell.
StyledRect {
    id: root
    property string source: ""
    property bool critical: false
    property real size: 42
    implicitWidth: size
    implicitHeight: size
    radius: size / 2
    color: Theme.tint(Theme.colors.m3secondaryContainer)

    readonly property bool picture: source !== "" && !source.startsWith("image://icon/") && !/\/\.?icons\//.test(source)
    ClippingRectangle {
        anchors.fill: parent
        radius: width / 2
        color: "transparent"
        visible: root.picture
        Image {
            anchors.fill: parent
            source: root.picture ? root.source : ""
            fillMode: Image.PreserveAspectCrop   // a wide screenshot fills the disc, not squashed
            sourceSize: Qt.size(96, 96)          // never decode a full-size screenshot for a small disc
            asynchronous: true
        }
    }
    IconImage {
        anchors.centerIn: parent
        implicitSize: Math.round(root.size * 0.57)
        visible: root.source !== "" && !root.picture
        source: root.picture ? "" : root.source
    }
    MaterialIcon {
        anchors.centerIn: parent
        visible: root.source === ""
        icon: root.critical ? "release_alert" : "notifications"
        fallback: "󰂚"
        font.pixelSize: Math.round(root.size * 0.5)
        color: Theme.colors.m3onSecondaryContainer
    }
}
