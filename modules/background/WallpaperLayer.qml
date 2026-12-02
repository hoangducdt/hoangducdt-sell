import QtQuick
import QtQuick.Effects
import QtMultimedia
import qs.config
import qs.services
import qs.theme
import qs.components
import "../../lib/wallpaper.js" as W

// One wallpaper surface: image or looping muted video. `ready` once something is visible.
Item {
    id: root

    property string source: ""
    property bool blur: false
    property size textureSize: Qt.size(width, height)
    property size screenPx: Qt.size(0, 0)   // physical screen size: videos play from a copy at this size (ScaledVideos)
    property string screenName: ""
    readonly property string playSource: {
        if (kind !== "video") return source;
        try { return ScaledVideos.get(source, screenPx.width, screenPx.height, screenName) || source; } catch (e) { return source; }
    }
    readonly property string kind: W.kind(source) ?? ""
    readonly property bool videoAllowed: Config.get("wallpaper.video.enabled", true)
    // With the mpvpaper backend the video itself is drawn by mpvpaper; this layer only shows
    // a still frame for the crossfade.
    readonly property bool qtVideo: W.qtVideo({ kind, allowed: videoAllowed, backend: Config.get("wallpaper.video.backend", "mpvpaper"),
                                                 probed: Wallpaper.mpvProbed, hasMpvpaper: Wallpaper.hasMpvpaper })
    readonly property bool still: kind === "image" || (kind === "video" && !qtVideo)
    // videos: the first frame at the screen size (matches what mpvpaper shows first), else a thumbnail
    readonly property string firstFrame: {
        if (kind !== "video") return "";
        try { return ScaledVideos.still(source, screenPx.width, screenPx.height); } catch (e) { return ""; }
    }
    readonly property string stillSource: kind === "image" ? W.fileUrl(source) : kind === "video" ? (firstFrame || Thumbs.get(source)) : ""
    readonly property bool ready: still ? img.status === Image.Ready : (qtVideo ? (videoLoader.item?.hasVideo ?? false) : false)

    // Transition: `reveal` 0→1 is animated by Background. "fade" uses opacity; the others reveal
    // the new wallpaper through an animated mask (animated transitions).
    property real reveal: 0
    property string transition: "fade"      // fade | wipe | circle | swipe | blinds | diagonal | clock
    readonly property bool masked: transition !== "fade" && reveal > 0 && reveal < 1
    opacity: transition === "fade" ? reveal : (reveal > 0 ? 1 : 0)
    layer.enabled: masked
    layer.effect: MultiEffect {
        maskEnabled: true
        maskSource: maskItem
        maskThresholdMin: 0.5
        maskSpreadAtMin: 0.08
    }
    RevealMask {
        id: maskItem
        anchors.fill: parent
        visible: false
        // its texture only while a transition runs (a full-screen buffer per layer otherwise)
        layer.enabled: root.masked
        reveal: root.reveal
        transition: root.transition
    }

    Image {
        id: img

        anchors.fill: parent
        visible: root.still
        source: root.still ? root.stillSource : ""
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
        cache: false
        sourceSize: root.textureSize
    }

    // the Qt video player only for the Qt backend (mpvpaper draws the video itself; a still image
    // needs none) — not four idle media players per screen
    Loader {
        id: videoLoader
        anchors.fill: parent
        active: root.qtVideo
        sourceComponent: Component {
            Video {
                id: video

                anchors.fill: parent
                visible: root.qtVideo
                source: visible ? W.fileUrl(root.playSource) : ""
                fillMode: VideoOutput.PreserveAspectCrop
                loops: MediaPlayer.Infinite
                muted: Config.get("wallpaper.video.muted", true)
                // Save GPU while it isn't wanted (lib/wallpaper.js videoPaused: windows / fullscreen / never)
                readonly property bool hidden: W.videoPaused(Config.get("wallpaper.video.pause", "windows"), {
                    windows: Niri.activeWindows(root.screenName).length, fullscreen: Niri.fullscreen,
                    locked: ShellState.locked, performance: Theme.performance, idle: Idle.videoIdle, dimming: Idle.blanking })
                autoPlay: !hidden
                onHiddenChanged: hidden ? pause() : play()
            }
        }
    }
}
