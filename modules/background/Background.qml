import QtQuick
import QtQuick.Effects
import QtQuick.Shapes
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/wallpaper.js" as W

Scope {
    Variants {
        model: Config.get("wallpaper.enabled", true) ? Quickshell.screens : []

        PanelWindow {
            ScaleRepaint {}
            id: win

            required property ShellScreen modelData
            property int top: 0
            property var pending: null
            readonly property var layers: [layerA, layerB]

            function show(path: string): void {
                fade.stop();
                if (pending && pending.ready && pending.reveal >= 0.5) {
                    const old = layers[top];
                    pending.reveal = 1;
                    top = layers.indexOf(pending);
                    pending = null;
                    old.source = "";
                }
                const cur = layers[top];
                if (path === cur.source) {
                    if (pending) { pending.reveal = 0; pending.source = ""; pending = null; }
                    return;
                }
                const n = layers[1 - top];
                cur.z = 0;
                n.z = 1;
                n.reveal = 0;
                n.transition = pickTransition();
                n.source = path;
                pending = n;
                if (n.ready) startFade();
            }
            function pickTransition(): string {
                const kinds = ["fade", "wipe", "circle", "swipe", "blinds", "diagonal", "clock"];
                const t = Config.get("wallpaper.transitionType", "random");
                if (t === "random") return first ? "fade" : kinds[Math.floor(Math.random() * kinds.length)];
                return kinds.indexOf(t) >= 0 ? t : "fade";
            }
            property bool first: true
            function startFade(): void {
                fade.target = pending;
                fade.restart();
            }

            readonly property string myPath: Wallpaper.currentFor((modelData?.name ?? ""))
            readonly property bool mpvMode: (W.kind(myPath) ?? "") === "video"
                && Config.get("wallpaper.video.enabled", true)
                && Config.get("wallpaper.video.backend", "mpvpaper") === "mpvpaper"
                && Wallpaper.hasMpvpaper
            property bool mpvUp: false
            readonly property int pxW: Math.round((modelData?.width ?? 0) * (modelData?.devicePixelRatio || 1))
            readonly property int pxH: Math.round((modelData?.height ?? 0) * (modelData?.devicePixelRatio || 1))
            readonly property string playPath: {
                if ((W.kind(myPath) ?? "") !== "video") return myPath;
                try { return ScaledVideos.get(myPath, pxW, pxH, (modelData?.name ?? "")); } catch (e) { return myPath; }
            }

            readonly property string mpvSocket: Paths.runtimeDir + "/sell-mpv-" + (modelData?.name ?? "") + ".sock"
            readonly property bool videoPaused: W.videoPaused(Config.get("wallpaper.video.pause", "windows"), {
                windows: Niri.activeWindows((modelData?.name ?? "")).length, fullscreen: Niri.fullscreenOn((modelData?.name ?? "")),
                locked: ShellState.locked, performance: Theme.calm, idle: Idle.videoIdle, dimming: Idle.blanking })
            function sendPause(): void {
                if (!mpvMode || !mpv.running) return;
                pauser.command = ["socat", "-", "UNIX-CONNECT:" + mpvSocket];
                pauser.running = true;
            }
            onVideoPausedChanged: { sendPause(); updateRelease(); }
            property real pausedSince: 0
            property bool released: false
            readonly property int releaseMin: Config.get("wallpaper.video.releaseAfterMin", W.RELEASE_DEFAULT)
            onReleaseMinChanged: updateRelease()
            function updateRelease(): void {
                if (!videoPaused) { pausedSince = 0; released = false; releaseTimer.stop(); return; }
                if (!pausedSince) pausedSince = Date.now();
                const d = W.videoRelease(pausedSince, Date.now(), releaseMin);
                if (d < 0) { releaseTimer.stop(); released = false; }
                else if (d === 0) { releaseTimer.stop(); released = true; }
                else { releaseTimer.interval = d; releaseTimer.restart(); }
            }
            Timer { id: releaseTimer; onTriggered: win.updateRelease() }
            onReleasedChanged: syncMpv()
            readonly property string coverKey: ShellState.locked + "/" + Niri.fullscreenOn((modelData?.name ?? ""))
            onCoverKeyChanged: resendPause.restart()
            Timer { id: resendPause; interval: 1000; onTriggered: win.sendPause() }
            property var sentPaused: null
            Process {
                id: pauser
                stdinEnabled: true
                onStarted: { win.sentPaused = win.videoPaused; write(JSON.stringify({ command: ["set_property", "pause", win.videoPaused] }) + "\n"); stdinEnabled = false; }
                onExited: { stdinEnabled = true; if (win.sentPaused !== win.videoPaused) win.sendPause(); }
            }
            Timer { id: pauseAfterStart; interval: 1500; onTriggered: win.sendPause() }
            property var mpvState: W.mpvInit()
            property int mpvStarts: 0
            function syncMpv(): void {
                const cmd = mpvMode && win.playPath ? ["setpriv", "--pdeathsig", "KILL", "mpvpaper", "-o", W.mpvOptions(win.mpvSocket, win.mpvFps, ScaledVideos.fitFor((modelData?.name ?? ""))), "-p",
                                       (modelData?.name ?? ""), win.playPath] : null;
                mpvEvent({ type: "want", cmd: W.mpvCommandFor(cmd, released) });
            }
            function mpvEvent(ev: var): void {
                ev.now = Date.now();
                const r = W.mpvStep(mpvState, ev);
                mpvState = r.state;
                for (const a of r.actions) {
                    if (a.type === "start") {
                        mpv.command = a.cmd;
                        mpv.running = true;
                        pauseAfterStart.restart();
                        mpvStarts++;
                    } else if (a.type === "stop") mpv.running = false;
                    else if (a.type === "kill") { console.warn("mpvpaper did not exit, killing it:", (modelData?.name ?? "")); mpv.signal(9); }
                    else if (a.type === "tick") { mpvTick.interval = Math.max(1, a.ms); mpvTick.restart(); }
                }
                updateReveal();
                report();
            }
            onMpvModeChanged: syncMpv()
            readonly property int mpvFps: Config.get("wallpaper.video.fps", 30)
            onMpvFpsChanged: syncMpv()
            function report(): void {
                Wallpaper.reportPlayback((modelData?.name ?? ""), { path: myPath, play: playPath, mpvMode, mpvUp, running: mpv.running, cmd: mpvState.cmd ? mpvState.cmd[mpvState.cmd.length - 1] : "", wanted: mpvState.wanted ? mpvState.wanted[mpvState.wanted.length - 1] : "", windowVisible: visible, starts: mpvStarts, released });
            }
            onMpvUpChanged: report()
            onVisibleChanged: report()

            Process {
                id: mpv
                onExited: win.mpvEvent({ type: "exited" })
                onRunningChanged: win.updateReveal()
            }
            Timer { id: mpvTick; onTriggered: win.mpvEvent({ type: "tick" }) }
            function updateReveal(): void {
                const d = W.mpvRevealDelay(mpvState, mpv.running, Date.now());
                if (d < 0) { mpvReveal.stop(); mpvUp = false; }
                else if (d === 0) { mpvReveal.stop(); mpvUp = true; }
                else if (!mpvUp) { mpvReveal.interval = d; mpvReveal.restart(); }
            }
            Timer { id: mpvReveal; onTriggered: win.updateReveal() }

            readonly property bool coverWanted: !(mpvMode && mpvUp)
            property real cover: 1
            property real focusBlur: 0
            readonly property int handIn: 280
            readonly property int handOut: 520
            onCoverWantedChanged: {
                coverAnim.stop();
                coverAnim.to = coverWanted ? 1 : 0;
                coverAnim.duration = coverWanted ? handIn : handOut;
                coverAnim.start();
                if (coverWanted && mpvMode) { focusAnim.stop(); focusBlur = 0.55; focusAnim.start(); }
            }
            NumberAnimation { id: coverAnim; target: win; property: "cover"; easing.type: Easing.InOutQuad }
            NumberAnimation { id: focusAnim; target: win; property: "focusBlur"; to: 0; duration: W.MPV_REVEAL_AFTER + 300; easing.type: Easing.OutCubic }

            visible: coverWanted || cover > 0
            screen: modelData
            color: "transparent"
            WlrLayershell.namespace: "sell-wallpaper"
            WlrLayershell.layer: WlrLayer.Background
            exclusionMode: ExclusionMode.Ignore
            anchors { top: true; bottom: true; left: true; right: true }

            Component.onCompleted: { updateRelease(); if (myPath) { show(myPath); syncMpv(); } }
            onMyPathChanged: { show(myPath); syncMpv(); }
            onPlayPathChanged: syncMpv()
            Component.onDestruction: {
                if (mpv.running) mpv.signal(9);
            }

            NumberAnimation {
                id: fade

                property: "reveal"
                to: 1
                duration: Config.get("wallpaper.transition", 700)
                easing.type: Easing.InOutQuad
                onFinished: {
                    win.first = false;
                    const old = win.layers[win.top];
                    win.top = win.layers.indexOf(win.pending);
                    win.pending = null;
                    old.source = "";
                }
            }

            Item {
            id: content
            anchors.fill: parent
            opacity: win.cover
            layer.enabled: win.focusBlur > 0.01
            layer.effect: MultiEffect { blurEnabled: true; blur: win.focusBlur; blurMax: 48 }
            Rectangle { anchors.fill: parent; color: Theme.colors.m3surface }
            WallpaperLayer {
                id: layerA
                anchors.fill: parent
                screenPx: Qt.size(win.pxW, win.pxH)
                screenName: (win.modelData?.name ?? "")
                onReadyChanged: if (ready && win.pending === this) win.startFade()
            }
            WallpaperLayer {
                id: layerB
                anchors.fill: parent
                screenPx: Qt.size(win.pxW, win.pxH)
                screenName: (win.modelData?.name ?? "")
                onReadyChanged: if (ready && win.pending === this) win.startFade()
            }
            }

            readonly property bool loading: (win.pending !== null && !win.pending.ready)
                || (win.mpvMode && !win.mpvUp && (win.playPath === "" || ScaledVideos.working === win.myPath || win.mpvState.wanted !== null))
            onLoadingChanged: if (loading) { loadWait.restart(); giveUp.restart(); } else { loadWait.stop(); giveUp.stop(); spinner.shown = false; }
            Timer { id: loadWait; interval: 450; onTriggered: spinner.shown = win.loading }
            Timer { id: giveUp; interval: 120000; onTriggered: spinner.shown = false }
            StyledRect {
                id: spinner
                property bool shown: false
                anchors.centerIn: parent
                width: spinRow.implicitWidth + 32; height: 52
                radius: Theme.rounding.full
                color: Qt.alpha(Theme.colors.m3surfaceContainer, 0.85)
                opacity: shown ? 1 : 0
                visible: opacity > 0
                Behavior on opacity { Anim { kind: "effects" } }
                Row {
                    id: spinRow
                    anchors.centerIn: parent
                    spacing: 12
                    Item {
                        width: 24; height: 24
                        anchors.verticalCenter: parent.verticalCenter
                        Rectangle { anchors.fill: parent; radius: 12; color: "transparent"; border.width: 3; border.color: Qt.alpha(Theme.colors.m3primary, 0.25) }
                        Shape {
                            anchors.fill: parent
                            preferredRendererType: Shape.CurveRenderer
                            ShapePath {
                                strokeColor: Theme.colors.m3primary; strokeWidth: 3; fillColor: "transparent"; capStyle: ShapePath.RoundCap
                                PathAngleArc { centerX: 12; centerY: 12; radiusX: 10.5; radiusY: 10.5; startAngle: -90; sweepAngle: 110 }
                            }
                        }
                        RotationAnimation on rotation { id: spin; readonly property int spinPeriod: 900; running: spinner.visible; from: 0; to: 360; duration: spin.spinPeriod; loops: Animation.Infinite }
                    }
                    StyledText {
                        anchors.verticalCenter: parent.verticalCenter
                        text: ScaledVideos.working === win.myPath ? I18n.tr("Đang chuẩn bị video cho màn hình này…") : I18n.tr("Đang tải hình nền…")
                        color: Theme.colors.m3onSurface
                    }
                }
            }
        }
    }

    Variants {
        model: Config.get("wallpaper.enabled", true) && Config.get("wallpaper.backdrop", true) ? Quickshell.screens : []

        PanelWindow {
            ScaleRepaint {}
            required property ShellScreen modelData

            screen: modelData
            color: Theme.deskColors.m3surfaceDim
            WlrLayershell.namespace: "sell-backdrop"
            WlrLayershell.layer: WlrLayer.Background
            exclusionMode: ExclusionMode.Ignore
            anchors { top: true; bottom: true; left: true; right: true }

            Item {
                id: backdropSmall
                width: parent.width / 4; height: parent.height / 4
                scale: 4
                transformOrigin: Item.TopLeft
            Image {
                id: backdropImg

                anchors.fill: parent
                visible: false
                readonly property string path: Wallpaper.currentFor((modelData?.name ?? ""))
                source: W.kind(path) === "image" ? W.fileUrl(path) : W.kind(path) === "video" ? Thumbs.get(path) : ""
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
                sourceSize: Qt.size(parent.width, parent.height)
            }
            MultiEffect {
                anchors.fill: parent
                source: backdropImg
                visible: backdropImg.status === Image.Ready
                blurEnabled: true
                blur: 1.0
                blurMax: 12
                brightness: -0.15
                saturation: 0.1
            }
            }
        }
    }
}
