import QtQuick
import Quickshell.Io
import Quickshell.Widgets
import qs.config
import qs.theme
import qs.services

ClippingRectangle {
    id: root
    property real size: 44
    property string file: ""
    readonly property string path: file || (Config.get("general.avatar", "") || Paths.home + "/.face").replace(/^~(?=\/)/, Paths.home)
    implicitWidth: size
    implicitHeight: size
    radius: size / 2
    color: Qt.alpha(Theme.colors.m3primary, 0.2)
    property bool exists: false
    FileView {
        path: root.path
        printErrors: false
        watchChanges: true
        onFileChanged: reload()
        onLoaded: root.exists = true
        onLoadFailed: root.exists = false
    }
    Image {
        id: img
        anchors.fill: parent
        source: root.exists ? "file://" + root.path : ""
        fillMode: Image.PreserveAspectCrop
        sourceSize: Qt.size(root.size * 2, root.size * 2)
        cache: false
        asynchronous: true
    }
    MaterialIcon {
        visible: img.status !== Image.Ready
        anchors.centerIn: parent
        icon: "person"; fill: 1
        font.pixelSize: root.size * 0.55
        color: Theme.colors.m3primary
    }
}
