import QtQuick
import QtMultimedia
import qs.theme
import qs.services
import qs.components
import "../../lib/wallpaper.js" as W

Rectangle {
    id: root

    property string path: ""
    property bool emptyIcon: true
    readonly property string kind: W.kind(path) ?? ""
    property bool playing: true
    readonly property string clipUrl: kind === "video" ? PreviewClips.get(path) : ""

    color: "black"
    radius: 6
    clip: true

    Image {
        anchors.fill: parent
        source: root.kind === "video" ? Thumbs.get(root.path) : root.kind === "image" ? W.fileUrl(root.path) : ""
        sourceSize.width: 480
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
    }
    Loader {
        anchors.fill: parent
        active: root.playing && root.clipUrl !== "" && root.visible && ShellState.settingsOpen
        sourceComponent: Video {
            source: root.clipUrl
            fillMode: VideoOutput.PreserveAspectCrop
            loops: MediaPlayer.Infinite
            muted: true
            autoPlay: true
        }
    }
    MaterialIcon {
        visible: root.emptyIcon && root.kind === ""
        anchors.centerIn: parent
        icon: "movie"
        color: Theme.colors.m3onSurfaceVariant
        font.pixelSize: 28
    }
}
