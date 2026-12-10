import QtQuick
import QtMultimedia
import qs.theme
import qs.services
import qs.components
import "../../lib/wallpaper.js" as W

// Miniature of the SDDM login screen (sddm/hoangducdt/Main.qml): background, card position,
// clock style. Each property defaults to the saved option, so tiles override only one.
Rectangle {
    id: root

    property string position: LoginTheme.opts.position
    property string clock: LoginTheme.opts.clock
    property string background: LoginTheme.opts.background
    property real dim: LoginTheme.opts.dim
    readonly property real s: width / 320          // scale vs. a 320 px wide reference
    readonly property string bgPath: LoginTheme.bgPath(background, "")
    readonly property string bgKind: W.kind(bgPath) ?? ""

    radius: 6
    clip: true
    color: Theme.colors.m3surface
    gradient: background === "color" || !bgPath ? grad : null
    Gradient {
        id: grad
        GradientStop { position: 0; color: Qt.tint(Theme.colors.m3surface, Qt.alpha(Theme.colors.m3primary, 0.14)) }
        GradientStop { position: 1; color: Theme.colors.m3surface }
    }
    Image {
        anchors.fill: parent
        visible: root.bgKind === "image"
        source: visible ? W.fileUrl(root.bgPath) : ""
        sourceSize.width: 480
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
    }
    Image {   // videos: the shell's cached thumbnail
        anchors.fill: parent
        visible: root.bgKind === "video"
        source: visible ? Thumbs.get(root.bgPath) : ""
        sourceSize: Qt.size(640, 640)
        fillMode: Image.PreserveAspectCrop
        asynchronous: true
    }
    // the real video, from a small preview copy (thumbnail above until it is ready)
    readonly property string clipUrl: bgKind === "video" ? PreviewClips.get(bgPath) : ""
    Loader {
        anchors.fill: parent
        active: root.clipUrl !== "" && root.visible && ShellState.settingsOpen   // stop decoding when Settings closes
        sourceComponent: Video {
            source: root.clipUrl
            fillMode: VideoOutput.PreserveAspectCrop
            loops: MediaPlayer.Infinite
            muted: true
            autoPlay: true
        }
    }
    Rectangle { anchors.fill: parent; color: "black"; opacity: root.background === "color" ? 0 : root.dim }

    // clock (opposite side for side cards, above the card when centred)
    Column {
        visible: root.clock !== "none"
        width: parent.width * 0.42
        x: root.position === "center" ? (parent.width - width) / 2 : root.position === "left" ? parent.width - width - 14 * root.s : 14 * root.s
        y: root.position === "center" ? card.y - height - 6 * root.s : (parent.height - height) / 2
        readonly property int align: root.position === "left" ? Text.AlignRight : root.position === "right" ? Text.AlignLeft : Text.AlignHCenter
        Text { textFormat: Text.PlainText;
            width: parent.width; horizontalAlignment: parent.align
            visible: root.clock === "large" || root.clock === "minimal"
            text: root.clock === "minimal" ? "16:20 · " + Theme.fmtDate(new Date(2026, 0, 5), "ddd") : "16:20"
            color: Theme.colors.m3onSurface
            font.family: Theme.fontFamily
            font.pixelSize: (root.clock === "minimal" ? 9 : 26) * root.s
            font.weight: root.clock === "minimal" ? Font.Medium : Font.Light
        }
        Text { textFormat: Text.PlainText;
            width: parent.width; horizontalAlignment: parent.align
            visible: root.clock === "stacked"
            text: "16"; color: Theme.colors.m3onSurface; font.family: Theme.fontFamily; font.pixelSize: 26 * root.s; font.weight: Font.Bold
            lineHeight: 0.8
        }
        Text { textFormat: Text.PlainText;
            width: parent.width; horizontalAlignment: parent.align
            visible: root.clock === "stacked"
            text: "20"; color: Theme.colors.m3primary; font.family: Theme.fontFamily; font.pixelSize: 26 * root.s; font.weight: Font.Bold
            lineHeight: 0.8
        }
    }

    Rectangle {
        id: card
        width: 86 * root.s; height: 62 * root.s
        radius: 8 * root.s
        x: root.position === "left" ? parent.width * 0.08 : root.position === "right" ? parent.width * 0.92 - width : (parent.width - width) / 2
        y: root.position === "center" ? parent.height * 0.6 - height / 2 : (parent.height - height) / 2
        color: Qt.alpha(Theme.colors.m3surfaceContainer, 0.85)
        border.width: 1; border.color: Qt.alpha(Theme.colors.m3outline, 0.35)
        Rectangle {
            width: 20 * root.s; height: width; radius: width / 2
            anchors.horizontalCenter: parent.horizontalCenter
            y: 8 * root.s
            color: Qt.alpha(Theme.colors.m3primary, 0.25); border.width: 1; border.color: Theme.colors.m3primary
        }
        Rectangle {
            width: parent.width - 16 * root.s; height: 12 * root.s; radius: height / 2
            anchors.horizontalCenter: parent.horizontalCenter
            y: parent.height - height - 9 * root.s
            color: Qt.alpha(Theme.colors.m3surface, 0.7); border.width: 1; border.color: Qt.alpha(Theme.colors.m3outline, 0.6)
            Rectangle { width: parent.height - 3 * root.s; height: width; radius: width / 2; anchors.right: parent.right; anchors.rightMargin: 1.5 * root.s; anchors.verticalCenter: parent.verticalCenter; color: Theme.colors.m3primary }
        }
    }
}
