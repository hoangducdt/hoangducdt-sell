import QtQuick
import qs.theme
import qs.services

// A few real icons of one icon theme (SysLook.samples), in a grid; blank where it has none.
Grid {
    id: root
    property string theme: ""
    property real iconSize: 22
    readonly property var names: ["folder", "user-home", "utilities-terminal", "internet-web-browser", "text-x-generic", "preferences-system", "multimedia-audio-player", "image-x-generic"]
    readonly property var files: SysLook.samples[theme] ?? ({})
    columns: 4
    spacing: 5
    Repeater {
        model: root.names
        Item {
            required property string modelData
            width: root.iconSize; height: root.iconSize
            Image {
                anchors.fill: parent
                source: root.files[parent.modelData] ? "file://" + root.files[parent.modelData] : ""
                sourceSize: Qt.size(root.iconSize * 2, root.iconSize * 2)
                fillMode: Image.PreserveAspectFit
                asynchronous: true
            }
            Rectangle {
                anchors.fill: parent; anchors.margins: 4; radius: 3
                visible: !root.files[parent.modelData]
                color: Qt.alpha(Theme.colors.m3onSurfaceVariant, 0.12)
            }
        }
    }
}
