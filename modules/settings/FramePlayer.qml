import QtQuick
import qs.services

Rectangle {
    id: root

    property var frames: []
    property string still: ""
    property real fps: 24
    property bool playing: true
    property bool loop: true
    property int fillMode: Image.PreserveAspectFit
    property int index: 0

    color: "black"
    clip: true
    onFramesChanged: index = 0

    Timer {
        interval: 1000 / Math.max(1, root.fps)
        repeat: true
        running: root.playing && root.visible && ShellState.settingsOpen && root.frames.length > 1
        onTriggered: root.index = root.loop ? (root.index + 1) % root.frames.length : Math.min(root.index + 1, root.frames.length - 1)
    }
    Image {
        anchors.fill: parent
        anchors.margins: root.fillMode === Image.PreserveAspectFit ? 6 : 0
        source: root.frames.length ? "file://" + root.frames[root.index] : root.still ? "file://" + root.still : ""
        sourceSize.width: Math.ceil(root.width)
        fillMode: root.fillMode
        asynchronous: false
        cache: true
        smooth: true
    }
}
