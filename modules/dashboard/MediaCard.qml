import QtQuick
import QtQuick.Layouts
import Quickshell.Services.Mpris
import qs.theme
import qs.services
import qs.components

// Now playing: cover, title, seek bar, controls. `large` shows a bigger cover + visualiser.
ColumnLayout {
    id: root
    // the colours it draws with: the shell's (default), or the desktop widget's — a widget without
    // a card in light mode keeps the dark palette over the wallpaper (5.37)
    property var pal: Theme.colors

    property bool large: false
    property bool active: true   // false when the hosting panel is closed
    readonly property var p: Media.active


    spacing: Theme.spacing.normal

    // Keep position fresh while visible and playing.
    Timer {
        running: root.active && root.visible && (root.p?.isPlaying ?? false)
        interval: 1000
        repeat: true
        onTriggered: root.p?.positionChanged()
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: Theme.spacing.large

        // large: spinning disc with the equaliser ring around it
        VinylDisc {
            visible: root.large
            discSize: 180
            player: root.p
            active: root.active && root.visible
        }
        StyledRect {
            visible: !root.large
            implicitWidth: root.large ? 200 : 96
            implicitHeight: implicitWidth
            radius: Theme.rounding.large
            color: Theme.tint(root.pal.m3surfaceContainerHighest)
            clip: true
            Image {
                anchors.fill: parent
                source: root.p?.trackArtUrl ?? ""
                sourceSize: Qt.size(512, 512)   // a cover can be 3000 px
                fillMode: Image.PreserveAspectCrop
                asynchronous: true
                visible: status === Image.Ready
            }
            MaterialIcon {
                anchors.centerIn: parent
                visible: !(root.p?.trackArtUrl)
                icon: "music_note"
                font.pixelSize: parent.width * 0.4
                color: root.pal.m3onSurfaceVariant
            }
        }

        ColumnLayout {
            Layout.fillWidth: true
            spacing: 2
            StyledText { Layout.fillWidth: true; text: root.p?.trackTitle || I18n.tr("Không phát gì"); size: root.large ? "large" : "larger"; font.weight: Font.Bold; color: root.pal.m3onSurface }
            StyledText { Layout.fillWidth: true; text: root.p?.trackArtist ?? ""; color: root.pal.m3onSurfaceVariant }
            StyledText { Layout.fillWidth: true; visible: root.large; text: root.p?.trackAlbum ?? ""; size: "small"; color: root.pal.m3outline }
            StyledText {
                Layout.fillWidth: true; visible: !!root.p; size: "small"; color: root.pal.m3outline
                text: I18n.tr("qua %1").arg(root.p?.identity ?? "") + (Media.players.length > 1 ? "  ⇄" : "")
                // several players: a click switches to the next one (5.78)
                TapHandler { enabled: Media.players.length > 1; onTapped: Media.cyclePlayer(1) }
            }

            StyledSlider {
                Layout.fillWidth: true
                Layout.topMargin: Theme.spacing.small
                implicitHeight: 14
                visible: !!root.p
                from: 0
                to: Math.max(1, Media.length)
                value: root.p?.position ?? 0
                enabled: (root.p?.canSeek ?? false) && Media.length > 0
                onMoved: if (root.p) root.p.position = value
            }
            RowLayout {
                Layout.fillWidth: true
                visible: !!root.p
                StyledText { text: Media.fmt(root.p?.position ?? 0); size: "small"; color: root.pal.m3onSurfaceVariant }
                Item { Layout.fillWidth: true }
                StyledText { text: Media.fmt(Media.length); size: "small"; color: root.pal.m3onSurfaceVariant }
            }
            RowLayout {
                Layout.alignment: Qt.AlignHCenter
                spacing: Theme.spacing.small
                IconButton { visible: root.large; icon: "shuffle"; toggled: root.p?.shuffle ?? false; enabled: root.p?.shuffleSupported ?? false; padding: 6; onClicked: root.p.shuffle = !root.p.shuffle }
                IconButton { icon: "skip_previous"; padding: 6; enabled: root.p?.canGoPrevious ?? false; onClicked: Media.prev() }
                IconButton { icon: root.p?.isPlaying ? "pause" : "play_arrow"; type: "filled"; padding: 10; enabled: !!root.p; onClicked: Media.playPause() }
                IconButton { icon: "skip_next"; padding: 6; enabled: root.p?.canGoNext ?? false; onClicked: Media.next() }
                IconButton {
                    visible: root.large
                    icon: root.p?.loopState === MprisLoopState.Track ? "repeat_one" : "repeat"
                    toggled: (root.p?.loopState ?? MprisLoopState.None) !== MprisLoopState.None
                    enabled: root.p?.loopSupported ?? false
                    padding: 6
                    onClicked: root.p.loopState = root.p.loopState === MprisLoopState.None ? MprisLoopState.Playlist
                        : root.p.loopState === MprisLoopState.Playlist ? MprisLoopState.Track : MprisLoopState.None
                }
            }
        }
    }

    Visualiser {
        Layout.fillWidth: true
        Layout.preferredHeight: 70
        visible: root.large
        active: root.active && !Theme.calm
        style: "centered"
        bands: 72
        peak: true
        gap: 0.5
    }
}
