import QtQuick
import QtMultimedia

// Looping muted video background (own file: a missing QtMultimedia only loses the video).
Item {
    id: root
    property url source
    MediaPlayer {
        id: player
        source: root.source
        loops: MediaPlayer.Infinite
        videoOutput: out
        Component.onCompleted: play()
    }
    VideoOutput { id: out; anchors.fill: parent; fillMode: VideoOutput.PreserveAspectCrop }
}
