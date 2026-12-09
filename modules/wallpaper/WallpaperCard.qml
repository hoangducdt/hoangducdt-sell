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

    // Skewed parallelogram card (components/SkewClip: antialiased edges — a sheared item with
    // clip: true was cut by the stencil buffer, its slanted edges jagged, 5.71). The image is upright.
    readonly property real skew: -0.28
    SkewClip {
        id: card

        property real h: root.isCurrent ? root.baseHeight * 1.6 : root.baseHeight
        anchors.centerIn: parent
        anchors.horizontalCenterOffset: -root.skew * h / 2
        width: parent.width - Theme.spacing.normal
        height: h
        opacity: root.isCurrent ? 1 : 0.8
        skew: root.skew
        fill: Theme.colors.m3surfaceContainerHigh
        // accent border on the centred card
        borderWidth: root.isCurrent ? 3 : 1
        borderColor: root.isCurrent ? Theme.colors.m3primary : Qt.alpha(Theme.colors.m3primary, 0.35)

        Behavior on h { Anim { kind: "fastSpatial" } }
        Behavior on opacity { Anim { kind: "effects" } }

        Image {
            anchors.fill: parent
            source: root.isVideo ? Thumbs.get(root.modelData) : W.fileUrl(root.modelData)
            sourceSize: Qt.size(480, 300)
            fillMode: Image.PreserveAspectCrop
            asynchronous: true
            cache: true
            opacity: status === Image.Ready ? 1 : 0
            Behavior on opacity { Anim { kind: "effects" } }
        }
        // Muted looping preview
        Loader {
            anchors.fill: parent
            active: root.previewing
            sourceComponent: Video {
                source: W.fileUrl(root.modelData)
                fillMode: VideoOutput.PreserveAspectCrop
                loops: MediaPlayer.Infinite
                muted: true
                autoPlay: true
            }
        }

        overlay: [
            // Play button on video cards: hover = preview, click = keep previewing
            StyledRect {
                visible: root.isVideo
                anchors.centerIn: parent
                width: 40; height: 40; radius: 12
                color: Qt.alpha(Theme.colors.m3surface, root.previewing ? 0.3 : 0.55)
                z: 2
                MaterialIcon { anchors.centerIn: parent; icon: root.pinnedPreview ? "pause" : "play_arrow"; fill: 1; color: Theme.colors.m3onSurface; font.pixelSize: 22 }
                HoverHandler { id: playHover; cursorShape: Qt.PointingHandCursor }
                TapHandler { onTapped: { Sounds.play("tick"); if (root.ListView.view) root.ListView.view.pinnedPreview = root.pinnedPreview ? "" : root.modelData; } }
            },
            // Badges (favourite / applied), clear of the slanted right edge
            Row {
                anchors.top: parent.top
                anchors.right: parent.right
                anchors.topMargin: Theme.padding.normal
                anchors.rightMargin: Theme.padding.normal + Math.abs(root.skew) * (Theme.padding.normal + 26)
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
            },
            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                // only the parallelogram (this area is its bounding box)
                containmentMask: QtObject { function contains(p: point): bool { return card.inShape(Qt.point(p.x + card.x0, p.y)); } }
                onClicked: { Sounds.play("tick"); root.picked(root.index); }
            }
        ]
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
