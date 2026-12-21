import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/lyrics.js" as Ly

Item {
    id: root

    property string screenName: ""
    readonly property var barS: Theme.barFor(root.screenName)
    readonly property var player: Media.active

    readonly property bool shown: !!player && (player.trackTitle ?? "") !== ""
        && (!Config.forScreen("bar", root.screenName, "media.hideWhenIdle", false) || player.isPlaying)
    visible: shown
    readonly property bool showTitle: Config.forScreen("bar", root.screenName, "media.showTitle", true) && !Theme.barVerticalFor(root.screenName)
    readonly property int maxW: Config.forScreen("bar", root.screenName, "media.maxWidth", 260)
    readonly property string titleLine: (player?.trackTitle ?? "") + (player?.trackArtist ? "  •  " + player.trackArtist : "")
    readonly property bool lyricsOn: Config.forScreen("bar", root.screenName, "media.lyrics", false) && Lyrics.enabled
                                     && shown && showTitle && (player?.isPlaying ?? false)
    Hold { service: Lyrics; want: root.lyricsOn }
    readonly property string shownLine: lyricsOn && Lyrics.lines.length ? Ly.barLine(Lyrics.lines, Lyrics.index, titleLine) : titleLine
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
            font.pixelSize: root.barS.iconSize + 2
            color: Theme.colors.m3tertiary
        }
        StyledText {
            id: titleText
            visible: root.showTitle
            Layout.maximumWidth: root.maxW
            Layout.preferredWidth: root.lyricsOn && Lyrics.lines.length ? root.maxW : -1
            horizontalAlignment: Text.AlignHCenter
            size: "small"
            text: root.shownLine
            onTextChanged: if (root.lyricsOn) fadeIn.restart()
            NumberAnimation on opacity { id: fadeIn; running: false; from: 0.2; to: 1; duration: Theme.duration("expressiveDefaultEffects") }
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
