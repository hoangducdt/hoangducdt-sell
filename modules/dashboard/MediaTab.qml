import QtQuick
import QtQuick.Layouts
import Quickshell.Services.Mpris
import qs.theme
import qs.services
import qs.components
import "../media"

RowLayout {
    id: root

    property bool active: true
    readonly property var p: Media.active


    spacing: Theme.spacing.extraLarge

    Timer {
        running: root.active && (root.p?.isPlaying ?? false)
        interval: 1000
        repeat: true
        onTriggered: root.p?.positionChanged()
    }

    ColumnLayout {
        id: leftCol
        Layout.preferredWidth: 380
        Layout.maximumWidth: 380
        Layout.alignment: Qt.AlignTop
        spacing: Theme.spacing.small

        VinylDisc {
            Layout.alignment: Qt.AlignHCenter
            discSize: 200
            player: root.p
            active: root.active
        }
        StyledText {
            Layout.fillWidth: true
            Layout.topMargin: Theme.spacing.small
            horizontalAlignment: Text.AlignHCenter
            text: root.p?.trackTitle || I18n.tr("Không phát gì")
            size: "larger"
            font.weight: Font.Bold
            wrapMode: Text.Wrap
            maximumLineCount: 2
            elide: Text.ElideRight
        }
        StyledText {
            Layout.fillWidth: true
            horizontalAlignment: Text.AlignHCenter
            text: [root.p?.trackArtist, root.p?.trackAlbum].filter(s => s).join(" · ")
            color: Theme.colors.m3onSurfaceVariant
            elide: Text.ElideRight
        }
        RowLayout {
            Layout.alignment: Qt.AlignHCenter
            visible: !!root.p
            spacing: 2
            IconButton { visible: Media.players.length > 1; icon: "chevron_left"; padding: 2; tooltip: I18n.tr("Trình phát trước"); onClicked: Media.cyclePlayer(-1) }
            StyledText {
                text: I18n.tr("qua %1").arg(root.p?.identity ?? "") + (Media.players.length > 1 ? "  (" + (Media.activeIndex + 1) + "/" + Media.players.length + ")" : "")
                size: "small"
                color: Theme.colors.m3outline
            }
            IconButton { visible: Media.players.length > 1; icon: "chevron_right"; padding: 2; tooltip: I18n.tr("Trình phát sau"); onClicked: Media.cyclePlayer(1) }
            IconButton {
                icon: "keep"; padding: 2; toggled: Media.activePinned
                tooltip: Media.activePinned ? I18n.tr("Bỏ ghim trình phát") : I18n.tr("Ghim trình phát này (luôn chọn khi đang chạy)")
                onClicked: Media.togglePin()
            }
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
            StyledText { text: Media.fmt(root.p?.position ?? 0); size: "small"; color: Theme.colors.m3onSurfaceVariant }
            Item { Layout.fillWidth: true }
            StyledText { text: Media.fmt(Media.length); size: "small"; color: Theme.colors.m3onSurfaceVariant }
        }
        RowLayout {
            Layout.alignment: Qt.AlignHCenter
            spacing: Theme.spacing.small
            IconButton { icon: "shuffle"; toggled: root.p?.shuffle ?? false; enabled: root.p?.shuffleSupported ?? false; padding: 6; onClicked: root.p.shuffle = !root.p.shuffle }
            IconButton { icon: "skip_previous"; padding: 6; enabled: root.p?.canGoPrevious ?? false; onClicked: Media.prev() }
            IconButton { icon: root.p?.isPlaying ? "pause" : "play_arrow"; type: "filled"; padding: 12; enabled: !!root.p; onClicked: Media.playPause() }
            IconButton { icon: "skip_next"; padding: 6; enabled: root.p?.canGoNext ?? false; onClicked: Media.next() }
            IconButton {
                icon: root.p?.loopState === MprisLoopState.Track ? "repeat_one" : "repeat"
                toggled: (root.p?.loopState ?? MprisLoopState.None) !== MprisLoopState.None
                enabled: root.p?.loopSupported ?? false
                padding: 6
                onClicked: root.p.loopState = root.p.loopState === MprisLoopState.None ? MprisLoopState.Playlist
                    : root.p.loopState === MprisLoopState.Playlist ? MprisLoopState.Track : MprisLoopState.None
            }
        }
        Flow {
            Layout.fillWidth: true
            Layout.topMargin: Theme.spacing.small
            visible: MediaTimer.active || !!root.p
            spacing: Theme.spacing.small
            Hold { service: MediaTimer; want: root.active }
            MaterialIcon {
                icon: "bedtime"
                fill: MediaTimer.active ? 1 : 0
                height: 34
                verticalAlignment: Text.AlignVCenter
                color: MediaTimer.active ? Theme.colors.m3primary : Theme.colors.m3onSurfaceVariant
            }
            Chip {
                visible: MediaTimer.active
                text: (MediaTimer.plan?.mode === "track" ? I18n.tr("Dừng khi hết bài · ") : I18n.tr("Dừng nhạc sau ")) + Media.fmt(Math.ceil(MediaTimer.left))
                icon: "close"
                selected: true
                tooltip: I18n.tr("Huỷ hẹn giờ dừng nhạc")
                onClicked: MediaTimer.cancel()
            }
            Repeater {
                model: MediaTimer.active ? [] : MediaTimer.presets
                Chip {
                    required property int modelData
                    text: modelData + "′"
                    tooltip: I18n.tr("Dừng nhạc sau %1 phút").arg(modelData)
                    onClicked: MediaTimer.set(modelData)
                }
            }
            Chip {
                visible: !MediaTimer.active && (root.p?.length ?? 0) > 0
                text: I18n.tr("Hết bài")
                tooltip: I18n.tr("Dừng khi bài đang phát kết thúc")
                onClicked: MediaTimer.endOfTrack()
            }
        }
    }

    Rectangle { Layout.fillHeight: true; implicitWidth: 1; color: Theme.colors.m3outlineVariant }

    MediaExtras {
        Layout.fillWidth: true
        Layout.alignment: Qt.AlignTop
        open: root.active
        lyricsHeight: leftCol.implicitHeight - 50
    }
}
