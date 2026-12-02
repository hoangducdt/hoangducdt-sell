import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components

// Click: play/pause · right click: next · middle click: previous
Item {
    id: root

    readonly property var player: Media.active

    // bar.media.hideWhenIdle: hide while paused · bar.media.showTitle: icon only when false
    readonly property bool shown: !!player && (player.trackTitle ?? "") !== ""
        && (!Config.get("bar.media.hideWhenIdle", false) || player.isPlaying)
    visible: shown
    implicitWidth: row.implicitWidth
    implicitHeight: row.implicitHeight

    RowLayout {
        id: row

        anchors.centerIn: parent
        spacing: Theme.spacing.small

        MaterialIcon {
            icon: root.player?.isPlaying ? "pause_circle" : "play_circle"
            fallback: root.player?.isPlaying ? "󰏤" : "󰐊"
            fill: 1
            font.pixelSize: Theme.bar.iconSize + 2
            color: Theme.colors.m3tertiary
        }
        StyledText {
            visible: Config.get("bar.media.showTitle", true) && !Theme.barVertical
            Layout.maximumWidth: Config.get("bar.media.maxWidth", 260)
            size: "small"
            text: (root.player?.trackTitle ?? "") + (root.player?.trackArtist ? "  •  " + root.player.trackArtist : "")
        }
    }

    MouseArea {
        anchors.fill: parent
        acceptedButtons: Qt.LeftButton | Qt.RightButton | Qt.MiddleButton
        cursorShape: Qt.PointingHandCursor
        onClicked: m => {
            if (m.button === Qt.RightButton) Media.next();
            else if (m.button === Qt.MiddleButton) Media.playPause();
            else ShellState.toggle("media", "");
        }
    }
    HoverOpen { isOpen: ShellState.openPanel === "dashboard" && ShellState.dashboardTab === 1; onOpen: ShellState.openDashboard(1) }
}
