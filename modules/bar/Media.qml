import QtQuick
import QtQuick.Layouts
import qs.config
import qs.theme
import qs.services
import qs.components
import "../../lib/lyrics.js" as Ly

// Click: play/pause · right click: next · middle click: previous
Item {
    id: root

    property string screenName: ""          // the bar's screen: its own settings (Config.forScreen), "" = common
    readonly property var barS: Theme.barFor(root.screenName)   // this screen's bar sizes (3.18.4)
    readonly property var player: Media.active

    // bar.media.hideWhenIdle: hide while paused · bar.media.showTitle: icon only when false
    readonly property bool shown: !!player && (player.trackTitle ?? "") !== ""
        && (!Config.forScreen("bar", root.screenName, "media.hideWhenIdle", false) || player.isPlaying)
    visible: shown
    readonly property bool showTitle: Config.forScreen("bar", root.screenName, "media.showTitle", true) && !Theme.barVerticalFor(root.screenName)
    readonly property int maxW: Config.forScreen("bar", root.screenName, "media.maxWidth", 260)
    readonly property string titleLine: (player?.trackTitle ?? "") + (player?.trackArtist ? "  •  " + player.trackArtist : "")
    // 6.125 (bar.media.lyrics): the synced lyric line while it plays, else the title (lib/lyrics.js
    // barLine); lyrics are fetched only then (services/Lyrics.qml, media.lyrics)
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
            // (lyrics: the whole width, so the bar doesn't grow and shrink at every line)
            Layout.preferredWidth: root.lyricsOn && Lyrics.lines.length ? root.maxW : -1
            horizontalAlignment: Text.AlignHCenter
            size: "small"
            text: root.shownLine
            // 6.125: a new lyric line fades in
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
