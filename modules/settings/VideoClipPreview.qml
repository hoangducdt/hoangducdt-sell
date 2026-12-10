import QtQuick
import QtMultimedia
import qs.theme
import qs.services
import qs.components
import "../../lib/wallpaper.js" as W

// A video played muted and looped from its small preview copy (PreviewClips); the cached
// thumbnail until the copy is ready. Non-video paths show the image itself.
Rectangle {
    id: root

    property string path: ""
    readonly property string kind: W.kind(path) ?? ""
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
        active: root.clipUrl !== "" && root.visible && ShellState.settingsOpen   // stop decoding when Settings closes
        sourceComponent: Video {
            source: root.clipUrl
            fillMode: VideoOutput.PreserveAspectCrop
            loops: MediaPlayer.Infinite
            muted: true
            autoPlay: true
        }
    }
    MaterialIcon {   // nothing to show (no file / not an image or video)
        visible: root.kind === ""
        anchors.centerIn: parent
        icon: "movie"
        color: Theme.colors.m3onSurfaceVariant
        font.pixelSize: 28
    }
}
