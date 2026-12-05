import QtQuick
import QtMultimedia
import QtQuick.Layouts
import qs.theme
import qs.services
import qs.components
import "../../lib/wallpaper.js" as W

// One carousel card. The centred (current) card grows and shows its name.
Item {
    id: root

    required property string modelData
    required property int index
    property real baseWidth: 220
    property real baseHeight: 140
    readonly property bool isCurrent: ListView.isCurrentItem
    readonly property bool isVideo: W.kind(modelData) === "video"
    // Applied on any screen (per-screen wallpapers)
    readonly property bool isApplied: modelData === Wallpaper.current || Object.values(Wallpaper.perScreen).indexOf(modelData) >= 0
    // Video preview: hovering the play button plays it; clicking it keeps it playing.
    // One pinned preview at a time (stored on the view); only while the picker is open.
    readonly property bool pinnedPreview: !!ListView.view && ListView.view.pinnedPreview === modelData
    readonly property bool previewing: isVideo && ShellState.openPanel === "wallpaper" && (pinnedPreview || playHover.hovered)
    signal picked(int index)

    width: isCurrent ? baseWidth * 1.6 : baseWidth
    height: ListView.view ? ListView.view.height : baseHeight * 1.6

    Behavior on width {
        Anim { kind: "fastSpatial" }
    }

    // Skewed parallelogram card: the frame is sheared, the image inside is
    // sheared back so it is not distorted.
    readonly property real skew: -0.28
    Item {
        id: card

        property real h: root.isCurrent ? root.baseHeight * 1.6 : root.baseHeight
        anchors.centerIn: parent
        anchors.horizontalCenterOffset: -root.skew * h / 2
        width: parent.width - Theme.spacing.normal
        height: h
        opacity: root.isCurrent ? 1 : 0.8
        clip: true
        transform: Matrix4x4 { matrix: Qt.matrix4x4(1, root.skew, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1) }

        Behavior on h { Anim { kind: "fastSpatial" } }
        Behavior on opacity { Anim { kind: "effects" } }

        Rectangle { anchors.fill: parent; color: Theme.colors.m3surfaceContainerHigh }

        Image {
            // Undo the shear and widen so the parallelogram is fully covered.
            x: -Math.abs(root.skew) * card.h
            width: card.width + Math.abs(root.skew) * card.h * 2
            height: card.height
            transform: Matrix4x4 { matrix: Qt.matrix4x4(1, -root.skew, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1) }
            source: root.isVideo ? Thumbs.get(root.modelData) : W.fileUrl(root.modelData)
            sourceSize: Qt.size(480, 300)
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            cache: true
            opacity: status === Image.Ready ? 1 : 0
            Behavior on opacity { Anim { kind: "effects" } }
        }

        // Muted looping preview, sheared back like the still image.
        Loader {
            active: root.previewing
            x: -Math.abs(root.skew) * card.h
            width: card.width + Math.abs(root.skew) * card.h * 2
            height: card.height
            transform: Matrix4x4 { matrix: Qt.matrix4x4(1, -root.skew, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1) }
            sourceComponent: Video {
                source: W.fileUrl(root.modelData)
                fillMode: VideoOutput.PreserveAspectCrop
                loops: MediaPlayer.Infinite
                muted: true
                autoPlay: true
            }
        }

        // Play button on video cards: hover = preview, click = keep previewing
        StyledRect {
            visible: root.isVideo
            anchors.centerIn: parent
            width: 40; height: 40; radius: 12
            color: Qt.alpha(Theme.colors.m3surface, root.previewing ? 0.3 : 0.55)
            transform: Matrix4x4 { matrix: Qt.matrix4x4(1, -root.skew, 0, root.skew * 20, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1) }
            z: 2
            MaterialIcon { anchors.centerIn: parent; icon: root.pinnedPreview ? "pause" : "play_arrow"; fill: 1; color: Theme.colors.m3onSurface; font.pixelSize: 22 }
            HoverHandler { id: playHover; cursorShape: Qt.PointingHandCursor }
            TapHandler { onTapped: { Sounds.play("tick"); if (root.ListView.view) root.ListView.view.pinnedPreview = root.pinnedPreview ? "" : root.modelData; } }
        }

        // Badges (favourite / applied)
        Row {
            anchors.top: parent.top
            anchors.right: parent.right
            anchors.margins: Theme.padding.normal
            spacing: Theme.spacing.small
            Repeater {
                model: [
                    { show: Wallpaper.isFavorite(root.modelData), icon: "favorite" },
                    { show: root.isApplied, icon: "check_circle" }
                ].filter(b => b.show)
                StyledRect {
                    required property var modelData
                    width: 26; height: 26; radius: 13
                    color: Qt.alpha(Theme.colors.m3surface, 0.75)
                    MaterialIcon { anchors.centerIn: parent; icon: parent.modelData.icon; fill: 1; font.pixelSize: Theme.fontSize.normal + 1; color: Theme.colors.m3primary }
                }
            }
        }

        // Accent border on the centred card
        Rectangle {
            anchors.fill: parent
            color: "transparent"
            border.width: root.isCurrent ? 3 : 1
            border.color: root.isCurrent ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3primary, 0.35)
        }

        MouseArea {
            anchors.fill: parent
            cursorShape: Qt.PointingHandCursor
            onClicked: { Sounds.play("tick"); root.picked(root.index); }
        }
    }

    // Name under the centred card
    StyledText {
        visible: root.isCurrent
        anchors.top: card.bottom
        anchors.topMargin: Theme.spacing.small
        anchors.horizontalCenter: parent.horizontalCenter
        width: parent.width
        horizontalAlignment: Text.AlignHCenter
        text: W.baseName(root.modelData)
        size: "small"
        color: Theme.colors.m3onSurfaceVariant
    }
}
