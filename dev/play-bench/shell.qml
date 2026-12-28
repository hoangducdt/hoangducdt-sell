//@ pragma UseQApplication
//@ pragma AppId dev.hoangducdt.sell.playbench
import QtQuick
import QtMultimedia
import Quickshell

ShellRoot {
    FloatingWindow {
        id: win
        readonly property real seconds: Number(Quickshell.env("BENCH_SECONDS") || 10)
        property int decoded: 0
        property int drawn: 0
        property real from: 0
        property real began: 0
        property real worst: 0
        property bool counting: false
        implicitWidth: 1280
        implicitHeight: 720
        fullscreen: true
        color: "black"
        onClosed: Qt.quit()

        MediaPlayer {
            id: player
            source: "file://" + Quickshell.env("BENCH_FILE")
            autoPlay: true
            videoOutput: out
            audioOutput: AudioOutput { muted: true }
            onErrorOccurred: (code, text) => { console.log("BENCH " + JSON.stringify({ error: text })); Qt.quit(); }
            onPlayingChanged: if (player.playing) warm.start()
        }
        VideoOutput { id: out; anchors.fill: parent }
        Connections {
            target: out.videoSink
            function onVideoFrameChanged(): void { if (win.counting) win.decoded++; }
        }
        FrameAnimation {
            running: win.counting
            onTriggered: { win.drawn++; win.worst = Math.max(win.worst, frameTime); }
        }
        Timer { id: warm; interval: 2000; onTriggered: { win.from = player.position; win.began = Date.now(); win.counting = true; console.log("BENCH start"); } }
        Timer {
            interval: 50
            repeat: true
            running: win.counting
            onTriggered: {
                const wall = (Date.now() - win.began) / 1000;
                if (wall < win.seconds) return;
                win.counting = false;
                console.log("BENCH " + JSON.stringify({ wall: wall, media: (player.position - win.from) / 1000, decoded: win.decoded, drawn: win.drawn, worstMs: Math.round(win.worst * 1000) }));
                Qt.quit();
            }
        }
    }
}
