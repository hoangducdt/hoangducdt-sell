import QtQuick
import QtMultimedia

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
