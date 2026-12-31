import QtQuick
import Quickshell
import Quickshell.Io
import qs.theme
import qs.components

StyledRect {
    id: root

    required property var source
    property bool selected: false
    readonly property var screen: Quickshell.screens.find(s => s.name === source.app) ?? null
    signal clicked

    implicitHeight: 190
    radius: Theme.rounding.normal
    color: selected ? Theme.tint(Theme.colors.m3secondaryContainer) : Theme.tint(Theme.colors.m3surfaceContainer)
    border.width: selected ? 2 : 0
    border.color: Theme.colors.m3primary

    Item {
        id: frame
        anchors { left: parent.left; right: parent.right; top: parent.top; bottom: label.top; margins: Theme.padding.normal }
        readonly property real ratio: root.screen ? root.screen.width / root.screen.height : 16 / 9
        Image {
            id: thumb
            anchors.centerIn: parent
            width: Math.min(frame.width, frame.height * frame.ratio)
            height: width / frame.ratio
            sourceSize: Qt.size(640, 400)
            fillMode: Image.PreserveAspectFit
            cache: false
            asynchronous: true
        }
        MaterialIcon {
            anchors.centerIn: parent
            visible: thumb.status !== Image.Ready
            icon: "desktop_windows"
            font.pixelSize: 56
            color: Theme.colors.m3onSurfaceVariant
        }
        Process {
            readonly property string at: (Quickshell.env("SELL_SHARE_OUT") || "").replace(/[^/]*$/, "") + root.source.key + ".jpg"
            running: root.screen !== null && at[0] === "/"
            command: ["grim", "-s", "0.3", "-t", "jpeg", "-o", root.source.app, at]
            onExited: code => { if (code === 0) thumb.source = "file://" + at; }
        }
    }
    StyledText {
        id: label
        anchors { left: parent.left; right: parent.right; bottom: parent.bottom; margins: Theme.padding.normal }
        text: root.source.app + (root.source.title ? " · " + root.source.title : "")
        elide: Text.ElideRight
        horizontalAlignment: Text.AlignHCenter
    }
    StateLayer { onActivated: root.clicked() }
}
