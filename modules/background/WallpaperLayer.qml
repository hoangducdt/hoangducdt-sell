import QtQuick
import QtQuick.Effects
import QtMultimedia
import qs.config
import qs.services
import qs.theme
import qs.components
import "../../lib/wallpaper.js" as W

Item {
    id: root

    property string source: ""
    property bool blur: false
    property size textureSize: Qt.size(width, height)
    property size screenPx: Qt.size(0, 0)
    property string screenName: ""
    readonly property string playSource: {
        if (kind !== "video") return source;
        try { return ScaledVideos.get(source, screenPx.width, screenPx.height, screenName) || source; } catch (e) { return source; }
    }
    readonly property string kind: W.kind(source) ?? ""
    readonly property string fit: { try { return ScaledVideos.fitFor(screenName); } catch (e) { return "cover"; } }
    readonly property bool videoAllowed: Config.get("wallpaper.video.enabled", true)
    readonly property bool qtVideo: W.qtVideo({ kind, allowed: videoAllowed, backend: Config.get("wallpaper.video.backend", "mpvpaper"),
                                                 probed: Wallpaper.mpvProbed, hasMpvpaper: Wallpaper.hasMpvpaper })
    readonly property bool still: kind === "image" || (kind === "video" && !qtVideo)
    readonly property string firstFrame: {
        if (kind !== "video") return "";
        try { return ScaledVideos.still(source, screenPx.width, screenPx.height, screenName); } catch (e) { return ""; }
    }
    readonly property string stillSource: kind === "image" ? W.fileUrl(source) : kind === "video" ? (firstFrame || Thumbs.get(source)) : ""
    readonly property bool ready: still ? img.status === Image.Ready : (qtVideo ? (videoLoader.item?.hasVideo ?? false) : false)

    property real reveal: 0
    property string transition: "fade"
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
        layer.enabled: root.masked
        reveal: root.reveal
        transition: root.transition
    }

    Image {
        id: blurSrc
        anchors.fill: parent
        visible: false
        source: root.still && root.fit === "blur" && root.kind === "image" ? root.stillSource : ""
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
        sourceSize: Qt.size(root.textureSize.width / 4, root.textureSize.height / 4)
    }
    MultiEffect {
        anchors.fill: parent
        visible: blurSrc.status === Image.Ready
        source: blurSrc
        blurEnabled: true; blur: 1.0; blurMax: 48
        brightness: -0.06
    }
    Image {
        id: img

        anchors.fill: parent
        visible: root.still
        source: root.still ? root.stillSource : ""
        fillMode: root.fit === "cover" || root.kind === "video" ? Image.PreserveAspectCrop : Image.PreserveAspectFit
        asynchronous: true
        cache: false
        sourceSize: root.textureSize
    }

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
                fillMode: root.fit === "cover" ? VideoOutput.PreserveAspectCrop : VideoOutput.PreserveAspectFit
                loops: MediaPlayer.Infinite
                muted: Config.get("wallpaper.video.muted", true)
                readonly property bool hidden: W.videoPaused(Config.get("wallpaper.video.pause", "windows"), {
                    windows: Niri.activeWindows(root.screenName).length, fullscreen: Niri.fullscreenOn(root.screenName),
                    locked: ShellState.locked, performance: Theme.calm, idle: Idle.videoIdle, dimming: Idle.blanking })
                autoPlay: !hidden
                onHiddenChanged: hidden ? pause() : play()
                onSourceChanged: if (!hidden && visible) play()
            }
        }
    }
}
